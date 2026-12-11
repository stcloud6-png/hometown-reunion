-- Class Awards survey (2026-12-11).
-- New question types (number, year, month/year, yes/no + detail), award rules per question,
-- organizers-only results, a sign-in prompt for classmates, and a per-classmate prompt status.
-- Additive: existing polls and the current site keep working.

-- ---------------------------------------------------------------- tables
alter table private.poll_questions drop constraint if exists poll_questions_kind_check;
alter table private.poll_questions add constraint poll_questions_kind_check
  check (kind = any (array['single','multi','text','number','year','month','yesno']));
alter table private.poll_questions add column if not exists awards jsonb not null default '[]'::jsonb;
alter table private.poll_questions add column if not exists detail_label text check (length(detail_label) <= 120);

alter table private.poll_answers add column if not exists num_answer numeric;
alter table private.poll_answers add column if not exists month_answer date;

alter table private.polls add column if not exists results_private boolean not null default false;
alter table private.polls add column if not exists ask_at_signin boolean not null default false;

create table if not exists private.poll_prompts (
  poll_id uuid not null references private.polls(id) on delete cascade,
  roster_id uuid not null references public.roster(id) on delete cascade,
  later_at timestamptz,
  never_at timestamptz,
  primary key (poll_id, roster_id)
);
alter table private.poll_prompts enable row level security;
revoke all on private.poll_prompts from anon, authenticated;

-- ---------------------------------------------------------------- helpers
-- Valid award rules: most, fewest, latest, earliest, yes (everyone who said yes), judge (organizers decide).
create or replace function private.poll_awards_clean(p jsonb)
 returns jsonb language sql immutable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', left(btrim(x ->> 'label'), 80), 'rule', x ->> 'rule')), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x
   where length(btrim(coalesce(x ->> 'label', ''))) > 0 and x ->> 'rule' in ('most','fewest','latest','earliest','yes','judge')
$$;

create or replace function private.poll_answer_given(a private.poll_answers)
 returns boolean language sql immutable set search_path to '' as $$
  select cardinality(a.choices) > 0 or coalesce(a.text_answer, '') <> '' or a.num_answer is not null or a.month_answer is not null
$$;

-- ---------------------------------------------------------------- poll_json (adds types, awards, private results)
create or replace function private.poll_json(p_id uuid, p_me uuid, p_org boolean)
 returns jsonb language sql stable security definer set search_path to '' as $function$
select jsonb_build_object('id', p.id, 'code', p.code, 'title', p.title, 'intro', p.intro,
  'status', private.poll_status(p), 'show_on_site', p.show_on_site, 'closes_at', p.closes_at, 'created_at', p.created_at,
  'results_private', p.results_private, 'ask_at_signin', p.ask_at_signin,
  'created_by', (select display_name from public.roster where id = p.created_by),
  'respondents', (select count(distinct a.roster_id) from private.poll_answers a where a.poll_id = p.id),
  'answered', exists (select 1 from private.poll_answers a where a.poll_id = p.id and a.roster_id = p_me),
  'questions', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'prompt', q.prompt, 'kind', q.kind, 'options', to_jsonb(q.options),
      'detail_label', q.detail_label, 'awards', q.awards,
      'counts', case when p.results_private and not p_org then '[]'::jsonb else
        (select coalesce(jsonb_agg((select count(*) from private.poll_answers a where a.question_id = q.id and (i - 1) = any (a.choices)) order by i), '[]'::jsonb) from generate_subscripts(q.options, 1) i) end,
      'responses', case when p.results_private and not p_org then null else
        (select count(*) from private.poll_answers a where a.question_id = q.id and private.poll_answer_given(a)) end,
      'mine', (select jsonb_build_object('choices', to_jsonb(a.choices), 'text', a.text_answer, 'number', a.num_answer, 'month', to_char(a.month_answer, 'YYYY-MM'))
                 from private.poll_answers a where a.question_id = q.id and a.roster_id = p_me),
      'answers', case when p_org then (select coalesce(jsonb_agg(jsonb_build_object('name', r.display_name, 'choices', to_jsonb(a.choices), 'text', a.text_answer,
                 'number', a.num_answer, 'month', to_char(a.month_answer, 'YYYY-MM')) order by r.display_name), '[]'::jsonb)
            from private.poll_answers a join public.roster r on r.id = a.roster_id where a.question_id = q.id) end) order by q.pos)
    from private.poll_questions q where q.poll_id = p.id), '[]'::jsonb),
  'org', case when p_org then jsonb_build_object('raw_status', p.status, 'source_text', p.source_text, 'decline_note', p.decline_note, 'submitted_at', p.submitted_at,
    'approved_by', (select display_name from public.roster where id = p.approved_by), 'approved_at', p.approved_at, 'mine', p.created_by = p_me,
    'can_edit', p.status in ('draft','pending','declined') and (p.created_by = p_me or private.poll_is_approver(p_me)),
    'can_release', p.status in ('pending','draft') and private.poll_is_approver(p_me) and (p.status = 'pending' or p.created_by = p_me),
    'can_close', private.poll_status(p) = 'live' and (p.created_by = p_me or private.poll_is_approver(p_me)),
    'can_settings', p.created_by = p_me or private.poll_is_approver(p_me),
    'can_delete', case when p.status in ('live','closed') then private.poll_is_approver(p_me) else (p.created_by = p_me or private.poll_is_approver(p_me)) end) end)
from private.polls p where p.id = p_id $function$;

-- ---------------------------------------------------------------- org_poll_save (same signature; questions may carry awards + detail_label)
create or replace function public.org_poll_save(p_id uuid, p_title text, p_intro text, p_closes_at timestamp with time zone, p_show boolean, p_questions jsonb, p_source text, p_submit boolean)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare me uuid := private.org_me(); p private.polls; x jsonb; i int := 0; k text; opts text[]; old text; nw text;
begin
  if me is null then raise exception 'organizers only'; end if;
  if jsonb_typeof(p_questions) <> 'array' or jsonb_array_length(p_questions) not between 1 and 15 then raise exception 'a poll needs 1 to 15 questions'; end if;
  if length(btrim(coalesce(p_title, ''))) < 3 then raise exception 'please give the poll a title'; end if;
  if p_closes_at is not null and p_closes_at <= now() then raise exception 'the closing date has already passed'; end if;
  if p_id is null then insert into private.polls (title, created_by) values (left(btrim(p_title), 120), me) returning * into p; old := null;
  else
    select * into p from private.polls where id = p_id for update;
    if p.id is null then raise exception 'poll not found'; end if;
    if p.status not in ('draft','pending','declined') then raise exception 'a posted poll can''t be edited; close it and make a new one'; end if;
    if p.created_by <> me and not private.poll_is_approver(me) then raise exception 'only the poll''s creator or an approver can edit it'; end if;
    old := p.status;
  end if;
  nw := case when p_submit then 'pending' when p.status = 'pending' then 'pending' else 'draft' end;
  update private.polls set title = left(btrim(p_title), 120), intro = nullif(left(btrim(coalesce(p_intro, '')), 1000), ''), closes_at = p_closes_at, show_on_site = coalesce(p_show, true),
         source_text = coalesce(nullif(left(coalesce(p_source, ''), 10000), ''), source_text), status = nw, updated_at = now(),
         submitted_at = case when p_submit then now() else submitted_at end, decline_note = case when p_submit then null else decline_note end where id = p.id;
  delete from private.poll_questions where poll_id = p.id;
  for x in select * from jsonb_array_elements(p_questions) loop
    i := i + 1; k := coalesce(x ->> 'kind', 'single');
    if k not in ('single','multi','text','number','year','month','yesno') then raise exception 'unknown question type'; end if;
    if length(btrim(coalesce(x ->> 'prompt', ''))) = 0 then raise exception 'question % is empty', i; end if;
    opts := coalesce((select array_agg(left(btrim(o), 120) order by ord) from jsonb_array_elements_text(coalesce(x -> 'options', '[]'::jsonb)) with ordinality t(o, ord) where btrim(o) <> ''), '{}');
    if k = 'yesno' then opts := array['Yes','No'];
    elsif k in ('text','number','year','month') then opts := '{}';
    elsif cardinality(opts) not between 2 and 12 then raise exception 'question % needs 2 to 12 choices', i; end if;
    insert into private.poll_questions (poll_id, pos, prompt, kind, options, awards, detail_label)
    values (p.id, i, left(btrim(x ->> 'prompt'), 300), k, opts, private.poll_awards_clean(x -> 'awards'),
            case when k = 'yesno' then nullif(left(btrim(coalesce(x ->> 'detail_label', '')), 120), '') end);
  end loop;
  if old is distinct from nw then perform private.org_log(me, 'poll', null, left(btrim(p_title), 120), null, old, nw); end if;
  update private.organizer_questions set answer = 'Created a poll', answered_at = now() where roster_id = me and key like 'poll-offer%' and answer is null;
  return private.poll_json(p.id, me, true);
end $function$;

-- ---------------------------------------------------------------- settings: who sees results, ask at sign-in (also on live polls)
create or replace function public.org_poll_settings(p_id uuid, p_results_private boolean, p_ask_at_signin boolean)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare me uuid := private.org_me(); p private.polls;
begin
  if me is null then raise exception 'organizers only'; end if;
  select * into p from private.polls where id = p_id for update;
  if p.id is null then raise exception 'poll not found'; end if;
  if p.created_by <> me and not private.poll_is_approver(me) then raise exception 'only the poll''s creator or an approver can change this'; end if;
  update private.polls set results_private = coalesce(p_results_private, results_private), ask_at_signin = coalesce(p_ask_at_signin, ask_at_signin), updated_at = now() where id = p.id;
  if p.results_private is distinct from coalesce(p_results_private, p.results_private) then
    perform private.org_log(me, 'poll', null, p.title, null, case when p.results_private then 'results: organizers only' else 'results: everyone signed in' end,
                                                     case when p_results_private then 'results: organizers only' else 'results: everyone signed in' end);
  end if;
  if p.ask_at_signin is distinct from coalesce(p_ask_at_signin, p.ask_at_signin) then
    perform private.org_log(me, 'poll', null, p.title, null, case when p.ask_at_signin then 'asked at sign-in' else 'not asked at sign-in' end,
                                                     case when p_ask_at_signin then 'asked at sign-in' else 'not asked at sign-in' end);
  end if;
  return private.poll_json(p.id, me, true);
end $function$;

-- ---------------------------------------------------------------- voting (new types)
create or replace function public.poll_vote(p_poll uuid, p_answers jsonb)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare me uuid := private.jul_me(); p private.polls; q private.poll_questions; a jsonb; ch int[]; t text; num numeric; mon date; raw text; n int := 0;
begin
  if me is null then raise exception 'sign in with your claimed name to vote'; end if;
  select * into p from private.polls where id = p_poll;
  if p.id is null or private.poll_status(p) <> 'live' then raise exception 'this poll is closed'; end if;
  for q in select * from private.poll_questions where poll_id = p.id order by pos loop
    a := null;
    select x into a from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) x where x ->> 'question_id' = q.id::text limit 1;
    ch := coalesce((select array_agg(distinct v::int order by v::int) from jsonb_array_elements_text(coalesce(a -> 'choices', '[]'::jsonb)) v), '{}');
    t := nullif(left(btrim(coalesce(a ->> 'text', '')), 1000), '');
    num := null; mon := null;
    if q.kind in ('number','year') then
      ch := '{}'; t := null;
      raw := nullif(btrim(coalesce(a ->> 'number', '')), '');
      if raw is not null then
        if raw !~ '^\d{1,6}$' then raise exception 'please type a whole number for: %', q.prompt; end if;
        num := raw::numeric;
        if q.kind = 'year' and num not between 1950 and extract(year from now()) then raise exception 'please type a year between 1950 and now for: %', q.prompt; end if;
        if q.kind = 'number' and num > 10000 then raise exception 'that number looks too big for: %', q.prompt; end if;
      end if;
    elsif q.kind = 'month' then
      ch := '{}'; t := null;
      raw := nullif(btrim(coalesce(a ->> 'month', '')), '');
      if raw is not null then
        if raw !~ '^\d{4}-\d{2}$' then raise exception 'please pick a month and year for: %', q.prompt; end if;
        mon := to_date(raw || '-01', 'YYYY-MM-DD');
        if mon < date '1950-01-01' or mon > now()::date then raise exception 'please pick a month between 1950 and now for: %', q.prompt; end if;
      end if;
    elsif q.kind = 'text' then ch := '{}';
    elsif q.kind = 'yesno' then
      if cardinality(ch) > 1 then raise exception 'pick yes or no for: %', q.prompt; end if;
      if cardinality(ch) = 0 then t := null; end if;
    else t := null;
    end if;
    if exists (select 1 from unnest(ch) c where c < 0 or c >= cardinality(q.options)) then raise exception 'unknown choice'; end if;
    if q.kind = 'single' and cardinality(ch) > 1 then raise exception 'pick one answer for: %', q.prompt; end if;
    if cardinality(ch) = 0 and t is null and num is null and mon is null then delete from private.poll_answers where question_id = q.id and roster_id = me;
    else
      insert into private.poll_answers (question_id, poll_id, roster_id, choices, text_answer, num_answer, month_answer, updated_at)
      values (q.id, p.id, me, ch, t, num, mon, now())
      on conflict (question_id, roster_id) do update set choices = excluded.choices, text_answer = excluded.text_answer,
        num_answer = excluded.num_answer, month_answer = excluded.month_answer, updated_at = now();
      n := n + 1;
    end if;
  end loop;
  if n = 0 then raise exception 'please answer at least one question'; end if;
  return private.poll_json(p.id, me, false);
end $function$;

-- ---------------------------------------------------------------- sign-in prompt for classmates
-- The first live poll marked "ask at sign-in" that this classmate hasn't answered, hasn't declined,
-- and didn't put off in the last 7 days.
create or replace function public.poll_prompt_due()
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare me uuid := private.jul_me();
begin
  if me is null then return null; end if;
  return (select jsonb_build_object('id', p.id, 'code', p.code, 'title', p.title, 'intro', p.intro,
                  'questions', (select count(*) from private.poll_questions q where q.poll_id = p.id),
                  'created_by', (select display_name from public.roster where id = p.created_by))
            from private.polls p
            left join private.poll_prompts s on s.poll_id = p.id and s.roster_id = me
           where p.ask_at_signin and private.poll_status(p) = 'live'
             and not exists (select 1 from private.poll_answers a where a.poll_id = p.id and a.roster_id = me)
             and s.never_at is null and (s.later_at is null or s.later_at < now() - interval '7 days')
           order by p.approved_at nulls last limit 1);
end $function$;

create or replace function public.poll_prompt_seen(p_poll uuid, p_never boolean)
 returns void language plpgsql security definer set search_path to '' as $function$
declare me uuid := private.jul_me();
begin
  if me is null then raise exception 'claimed name required'; end if;
  if not exists (select 1 from private.polls where id = p_poll and status = 'live') then raise exception 'poll not found'; end if;
  insert into private.poll_prompts as x (poll_id, roster_id, later_at, never_at)
  values (p_poll, me, case when not coalesce(p_never, false) then now() end, case when coalesce(p_never, false) then now() end)
  on conflict (poll_id, roster_id) do update set later_at = case when not coalesce(p_never, false) then now() else x.later_at end,
    never_at = case when coalesce(p_never, false) then now() else x.never_at end;
end $function$;

revoke all on function public.org_poll_settings(uuid, boolean, boolean) from public, anon;
revoke all on function public.poll_prompt_due() from public, anon;
revoke all on function public.poll_prompt_seen(uuid, boolean) from public, anon;
grant execute on function public.org_poll_settings(uuid, boolean, boolean) to authenticated;
grant execute on function public.poll_prompt_due() to authenticated;
grant execute on function public.poll_prompt_seen(uuid, boolean) to authenticated;
revoke all on function private.poll_awards_clean(jsonb) from public, anon, authenticated;
revoke all on function private.poll_answer_given(private.poll_answers) from public, anon, authenticated;
