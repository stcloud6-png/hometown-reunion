-- Report a classmate's passing (plan part 3; owner approved 2026-12-11).
--  * Any signed-in classmate (claimed name) reports: who, year/date if known, how they heard, obituary link, note, OK to contact.
--  * Private queue: nothing public changes until an organizer confirms.
--  * Organizers see each report with the classmate's last activity on the site (sign-in or form update).
--  * "Confirm and add to In Memory": organizers with the RIP permission (owner). Uses the same RIP marking as the
--    organizer RIP button (org_set_rip) and the In Memory year/date (org_memorial_set). Any organizer may mark
--    "Can't confirm yet" or "Not correct". The reporter sees the outcome (and a one-time notice).

create table if not exists private.passing_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_roster_id uuid not null,
  target_roster_id uuid,
  target_yearbook_name text,
  target_name text not null check (char_length(btrim(target_name)) between 2 and 120),
  died_year integer check (died_year between 1987 and 2100),
  died_on date,
  source text check (char_length(source) <= 300),
  link text check (link ~ '^https://\S+$' and char_length(link) <= 500),
  note text check (char_length(note) <= 1500),
  ok_contact boolean not null default false,
  status text not null default 'new' check (status in ('new', 'unconfirmed', 'confirmed', 'not_correct')),
  org_note text check (char_length(org_note) <= 500),
  reviewed_by uuid,
  reviewed_at timestamptz,
  reporter_seen boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists passing_reports_status on private.passing_reports (status, created_at);
create index if not exists passing_reports_reporter on private.passing_reports (reporter_roster_id);
alter table private.passing_reports enable row level security;
revoke all on private.passing_reports from public, anon, authenticated;

-- Is this classmate already on the In Memory page?
create or replace function private.passing_is_rip(p_roster_id uuid, p_yearbook_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select 'RIP' = any(y.categories) from public.yearbook_names y
      where y.name = coalesce(p_yearbook_name, (select r.yearbook_name from public.roster r where r.id = p_roster_id and r.yearbook_confirmed))),
    false)
  or exists (select 1 from public.roster r where r.id = p_roster_id and r.status = 'memorial')
$$;
revoke all on function private.passing_is_rip(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- classmates
-- Name search for the report form (signed-in classmates): roster names and yearbook names not yet linked.
create or replace function public.passing_report_search(q text)
returns table(roster_id uuid, yearbook_name text, name text, page integer, already_rip boolean)
language plpgsql stable security definer set search_path = '' as $$
declare t text := btrim(coalesce(q, ''));
begin
  if private.memorial_author() is null then raise exception 'Please sign in.'; end if;
  if char_length(t) < 2 then return; end if;
  return query
    select x.rid, x.yb, x.nm, y.page, private.passing_is_rip(x.rid, x.yb)
      from (
        select r.id as rid, case when r.yearbook_confirmed then r.yearbook_name end as yb, r.display_name as nm
          from public.roster r
         where r.status <> 'pending_review'
           and (r.display_name ilike '%' || t || '%' or array_to_string(r.search_names, ' ') ilike '%' || t || '%' or r.yearbook_name ilike '%' || t || '%')
        union all
        select null, y2.name, y2.name
          from public.yearbook_names y2
         where y2.page is not null and y2.name ilike '%' || t || '%'
           and not exists (select 1 from public.roster r2 where r2.yearbook_name = y2.name and r2.yearbook_confirmed)
      ) x left join public.yearbook_names y on y.name = x.yb
     order by x.nm limit 15;
end $$;

create or replace function public.passing_report_submit(
  p_roster_id uuid, p_yearbook_name text, p_name text, p_year integer, p_date date,
  p_source text, p_link text, p_note text, p_ok_contact boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.memorial_author(); nm text; yb text; rid uuid; v uuid; y integer := coalesce(extract(year from p_date)::int, p_year);
        l text := nullif(btrim(p_link), '');
begin
  if me is null then raise exception 'Please sign in to send a report.'; end if;
  if p_roster_id is not null then
    select r.id, r.display_name, case when r.yearbook_confirmed then r.yearbook_name end into rid, nm, yb
      from public.roster r where r.id = p_roster_id and r.status <> 'pending_review';
    if rid is null then raise exception 'Classmate not found.'; end if;
  elsif p_yearbook_name is not null then
    select y2.name into yb from public.yearbook_names y2 where y2.name = p_yearbook_name and y2.page is not null;
    if yb is null then raise exception 'Classmate not found.'; end if;
    nm := yb;
  else
    nm := btrim(coalesce(p_name, ''));
    if char_length(nm) < 2 or char_length(nm) > 120 then raise exception 'Please type the classmate''s name.'; end if;
  end if;
  if (rid is not null or yb is not null) and private.passing_is_rip(rid, yb) then
    raise exception '% is already on the In Memory page.', nm;
  end if;
  if y is not null and (y < 1987 or y > extract(year from now())::int) then raise exception 'Please enter a year between 1987 and now.'; end if;
  if p_date is not null and p_date > current_date then raise exception 'That date is in the future.'; end if;
  if l is not null and (l !~ '^https://\S{4,}$' or char_length(l) > 500) then raise exception 'The link should start with https://'; end if;
  if char_length(p_source) > 300 or char_length(p_note) > 1500 then raise exception 'That is too long.'; end if;
  if (select count(*) from private.passing_reports where reporter_roster_id = me and status in ('new', 'unconfirmed')) >= 5 then
    raise exception 'You have several reports waiting already. The organizers will get to them soon.';
  end if;
  if exists (select 1 from private.passing_reports where reporter_roster_id = me and status in ('new', 'unconfirmed')
              and ((rid is not null and target_roster_id = rid) or (yb is not null and target_yearbook_name = yb) or (rid is null and yb is null and lower(target_name) = lower(nm)))) then
    raise exception 'You already reported this. The organizers will look into it.';
  end if;
  insert into private.passing_reports (reporter_roster_id, target_roster_id, target_yearbook_name, target_name, died_year, died_on, source, link, note, ok_contact)
  values (me, rid, yb, nm, y, p_date, nullif(btrim(p_source), ''), l, nullif(btrim(p_note), ''), coalesce(p_ok_contact, false))
  returning id into v;
  return v;
end $$;

-- The reporter's own reports and their outcome.
create or replace function public.passing_report_mine() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.target_name, 'status', p.status, 'org_note', p.org_note,
           'created_at', p.created_at, 'reviewed_at', p.reviewed_at, 'unseen', not p.reporter_seen) order by p.created_at desc), '[]'::jsonb)
    from private.passing_reports p where p.reporter_roster_id = private.memorial_author() and private.memorial_author() is not null
$$;

create or replace function public.passing_report_seen() returns void
language sql security definer set search_path = '' as $$
  update private.passing_reports set reporter_seen = true
   where reporter_roster_id = private.memorial_author() and private.memorial_author() is not null and not reporter_seen
$$;

-- ---------------------------------------------------------------- organizers
create or replace function public.org_passing_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.org_require('any');
begin
  return jsonb_build_object(
    'can_confirm', coalesce((select o.can_rip from private.organizers o where o.roster_id = me), false),
    'open', (select count(*) from private.passing_reports where status in ('new', 'unconfirmed')),
    'reports', coalesce((select jsonb_agg(x.j order by x.open_first, x.created_at desc) from (
      select (p.status not in ('new', 'unconfirmed')) as open_first, p.created_at, jsonb_build_object(
        'id', p.id, 'status', p.status, 'created_at', p.created_at, 'reviewed_at', p.reviewed_at,
        'reviewed_by', (select r.display_name from public.roster r where r.id = p.reviewed_by), 'org_note', p.org_note,
        'name', p.target_name, 'roster_id', p.target_roster_id, 'yearbook_name', p.target_yearbook_name,
        'page', (select y.page from public.yearbook_names y where y.name = p.target_yearbook_name),
        'linked', p.target_roster_id is not null or p.target_yearbook_name is not null,
        'already_rip', (p.target_roster_id is not null or p.target_yearbook_name is not null) and private.passing_is_rip(p.target_roster_id, p.target_yearbook_name),
        'died_year', p.died_year, 'died_on', p.died_on, 'source', p.source, 'link', p.link, 'note', p.note,
        'reporter', (select r.display_name from public.roster r where r.id = p.reporter_roster_id),
        'ok_contact', p.ok_contact,
        'reporter_email', case when p.ok_contact then (select lower(r.claimed_email) from public.roster r where r.id = p.reporter_roster_id) end,
        'target_claimed', exists (select 1 from public.roster r where r.id = p.target_roster_id and r.claimed_email is not null),
        'target_last_active', (select greatest(
             (select max(u.last_sign_in_at) from auth.users u where lower(u.email) = lower(r.claimed_email)),
             (select pe.updated_at from public.people pe where pe.id = r.person_id))
           from public.roster r where r.id = p.target_roster_id),
        'others', (select count(*) - 1 from private.passing_reports q where q.status in ('new', 'unconfirmed')
                    and ((p.target_roster_id is not null and q.target_roster_id = p.target_roster_id)
                      or (p.target_yearbook_name is not null and q.target_yearbook_name = p.target_yearbook_name)))
      ) as j
      from private.passing_reports p
     where p.status in ('new', 'unconfirmed') or p.reviewed_at > now() - interval '60 days') x), '[]'::jsonb));
end $$;

-- p_action: 'confirm' (RIP permission) | 'unconfirmed' | 'not_correct'. For a typed-in name, confirm needs the
-- organizer to pick the matching classmate (p_roster_id or p_yearbook_name).
create or replace function public.org_passing_review(p_id uuid, p_action text, p_note text default null,
  p_roster_id uuid default null, p_yearbook_name text default null, p_year integer default null, p_date date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); rep private.passing_reports; rid uuid; yb text; k text; y integer; d date; n text := nullif(btrim(p_note), '');
begin
  select * into rep from private.passing_reports where id = p_id;
  if rep.id is null then raise exception 'Report not found.'; end if;
  if p_action not in ('confirm', 'unconfirmed', 'not_correct') then raise exception 'Bad action.'; end if;
  if char_length(n) > 500 then raise exception 'Note is too long.'; end if;
  if p_action = 'confirm' then
    perform private.org_require('rip');
    rid := coalesce(p_roster_id, rep.target_roster_id);
    yb := case when p_roster_id is not null then null else coalesce(p_yearbook_name, rep.target_yearbook_name) end;
    if rid is null and yb is null then raise exception 'Pick the classmate this report is about first.'; end if;
    if rid is not null then
      select case when r.yearbook_confirmed then r.yearbook_name end into yb from public.roster r where r.id = rid;
    end if;
    if not private.passing_is_rip(rid, yb) then
      perform public.org_set_rip(case when yb is not null then null else rid end, yb, true);
    end if;
    k := case when yb is not null then 'yb:' || yb else 'r:' || rid end;
    y := coalesce(extract(year from coalesce(p_date, rep.died_on))::int, p_year, rep.died_year);
    d := coalesce(p_date, rep.died_on);
    if (y is not null or d is not null) and not exists (select 1 from private.memorials m where m.key = k and (m.died_year is not null or m.died_on is not null)) then
      perform public.org_memorial_set(k, y, d);
    end if;
    -- Every open report about the same classmate is settled together.
    update private.passing_reports set status = 'confirmed', org_note = coalesce(n, org_note), reviewed_by = me, reviewed_at = now(),
           reporter_seen = false, target_roster_id = coalesce(target_roster_id, rid), target_yearbook_name = coalesce(target_yearbook_name, yb)
     where id = rep.id or (status in ('new', 'unconfirmed') and ((rid is not null and target_roster_id = rid) or (yb is not null and target_yearbook_name = yb)));
  else
    update private.passing_reports set status = p_action, org_note = n, reviewed_by = me, reviewed_at = now(), reporter_seen = false where id = rep.id;
  end if;
  perform private.org_log(me, 'passing_report', rid, rep.target_name, null, rep.status,
    case p_action when 'confirm' then 'confirmed' else p_action end, jsonb_build_object('report', rep.id));
end $$;

revoke all on function public.passing_report_search(text), public.passing_report_submit(uuid, text, text, integer, date, text, text, text, boolean),
  public.passing_report_mine(), public.passing_report_seen(), public.org_passing_reports(),
  public.org_passing_review(uuid, text, text, uuid, text, integer, date) from public, anon;
grant execute on function public.passing_report_search(text), public.passing_report_submit(uuid, text, text, integer, date, text, text, text, boolean),
  public.passing_report_mine(), public.passing_report_seen(), public.org_passing_reports(),
  public.org_passing_review(uuid, text, text, uuid, text, integer, date) to authenticated;
