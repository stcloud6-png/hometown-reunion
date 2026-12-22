-- BHS '87 class photo, before the Dinner/Dance (owner, 2026-12-21).
--  * This repo is public: the time and place are NOT here. They go in private.class_notes, key 'photo_shoot' (a data step, not in the repo),
--    and photo_shoot_my() returns them only to classmates with a claimed name.
--  * Sign-in question: "Do you plan to be there?" Yes / I'd like to, but the time is difficult / Can't make it (+ optional note).
--  * "Yes" is also ticked in the person's events list (people.event_answers, already public by name, like Napoli lunch).
--  * "difficult" and "no" answers and every note stay in this private table: only the top-level organizers can read them.
create table if not exists private.photo_shoot_answers (
  roster_id uuid primary key references public.roster(id) on delete cascade,
  answer text check (answer in ('yes', 'difficult', 'no')),
  note text check (length(note) <= 300),
  answered_at timestamptz,
  remind_after timestamptz
);
alter table private.photo_shoot_answers enable row level security;
revoke all on private.photo_shoot_answers from public, anon, authenticated;

-- My answer, and whether to ask. Not asked: already answered, "Later" (3 days), marked not coming, not in Panama that day, or it's over.
create or replace function public.photo_shoot_my() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.jul_me(); a private.photo_shoot_answers; p public.people; ans text; d jsonb;
begin
  if me is null then return null; end if;
  select n.body::jsonb into d from private.class_notes n where n.key = 'photo_shoot';
  select * into a from private.photo_shoot_answers where roster_id = me;
  p := private.lead_me();
  ans := coalesce(a.answer, case when p.event_answers ? 'class-photo-20' then 'yes' end);
  return jsonb_build_object('answer', ans, 'note', a.note, 'details', d - 'starts_at',
    'due', ans is null and d is not null
       and now() < (d ->> 'starts_at')::timestamptz
       and coalesce(a.remind_after <= now(), true)
       and coalesce(p.arrival::date <= (d ->> 'date')::date and p.departure::date >= (d ->> 'date')::date, true)
       and not exists (select 1 from public.roster r where r.id = me and r.not_attending)
       and not exists (select 1 from public.roster_reunion rr where rr.roster_id = me and rr.reunion = 'jan2027' and rr.attending = 'no'));
end $$;

-- 'yes' | 'difficult' | 'no' | null (undo). Keeps the tick in the person's own events list in step.
create or replace function public.photo_shoot_answer(p_answer text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.jul_me(); p public.people; n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if me is null then raise exception 'claimed name required'; end if;
  if public.app_is_test_account() then raise exception 'The test account can''t answer for the class.' using errcode = '42501'; end if;
  if p_answer is not null and p_answer not in ('yes', 'difficult', 'no') then raise exception 'Bad answer.'; end if;
  if length(n) > 300 then raise exception 'Please keep the note under 300 characters.'; end if;
  insert into private.photo_shoot_answers (roster_id, answer, note, answered_at)
  values (me, p_answer, case when p_answer is not null then n end, now())
  on conflict (roster_id) do update set answer = excluded.answer, note = excluded.note, answered_at = now(), remind_after = null;
  p := private.lead_me();
  if p.id is not null then
    update public.people
       set event_answers = case when p_answer = 'yes' then coalesce(event_answers, '{}'::jsonb) || '{"class-photo-20": "planning"}'::jsonb
                                else coalesce(event_answers, '{}'::jsonb) - 'class-photo-20' end
     where id = p.id and (coalesce(event_answers, '{}'::jsonb) ? 'class-photo-20') is distinct from (p_answer is not distinct from 'yes');
  end if;
end $$;

create or replace function public.photo_shoot_later() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.jul_me();
begin
  if me is null then raise exception 'claimed name required'; end if;
  insert into private.photo_shoot_answers (roster_id, remind_after) values (me, now() + interval '3 days')
  on conflict (roster_id) do update set remind_after = excluded.remind_after;
end $$;

-- Ralph, John and Frank only.
create or replace function public.photo_shoot_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.org_require_top();
  return (
    with answered as (
      select r.id, r.display_name as name, a.answer, a.note, a.answered_at as at
        from private.photo_shoot_answers a join public.roster r on r.id = a.roster_id where a.answer is not null
    ), ticked as (  -- ticked in the events list without a sign-in answer
      select r.id, coalesce(r.display_name, p.name) as name, 'yes'::text as answer, null::text as note, p.updated_at as at
        from public.people p
        left join lateral (select x.id, x.display_name from public.roster x where lower(x.claimed_email) = lower(p.email) and x.status = 'claimed' limit 1) r on true
       where p.event_answers ? 'class-photo-20' and not coalesce(p.is_test, false) and not coalesce(p.hidden, false)
         and not exists (select 1 from answered a where a.id = r.id)
    ), everyone as (select * from answered union all select * from ticked)
    select jsonb_build_object(
      'yes', count(*) filter (where answer = 'yes'), 'difficult', count(*) filter (where answer = 'difficult'), 'no', count(*) filter (where answer = 'no'),
      'answers', coalesce(jsonb_agg(jsonb_build_object('name', name, 'answer', answer, 'note', note, 'at', at)
                   order by array_position(array['difficult', 'no', 'yes'], answer), lower(name)), '[]'::jsonb))
      from everyone);
end $$;

revoke all on function public.photo_shoot_my(), public.photo_shoot_answer(text, text), public.photo_shoot_later(), public.photo_shoot_overview() from public, anon;
grant execute on function public.photo_shoot_my(), public.photo_shoot_answer(text, text), public.photo_shoot_later(), public.photo_shoot_overview() to authenticated;

-- Private storage for the preview photo and clip: only classmates with a claimed name can open them (one-hour links). No upload rule.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('class-private', 'class-private', false, 10485760, array['image/jpeg', 'video/mp4']) on conflict (id) do nothing;
create policy "class private read" on storage.objects for select to authenticated
  using (bucket_id = 'class-private' and (select public.app_has_claimed_name()));
