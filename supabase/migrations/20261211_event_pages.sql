-- Part 4 (owner approved 2026-12-11): keeping event leads moving + an Event page for each get-together.
--  * Event page (signed-in classmates who picked the event, its lead, organizers): the plan, the WhatsApp group link,
--    RSVP Going / Maybe / Can't make it (+ guests), "I've joined the group". Everyone who picked the event sees the
--    names (owner). The lead and organizers also see who has joined the group, with contact details for a one-by-one
--    nudge (leads: only what classmates share; organizers: everything on file, same rule as Directory messaging).
--  * Sign-in reminder for classmates until they tap "I've joined" / "I'm not on WhatsApp" (Later = 3 days).
--  * Lead rhythm (owner: 1 / 2 / 5 days without progress): day 1 the lead's own sign-in reminder (existing),
--    day 2 organizers see "Nudge" with a ready message, day 5 flagged to Ralph, John and Frank.

create table if not exists private.event_members (
  activity_id text not null,
  roster_id uuid not null,
  rsvp text check (rsvp in ('going', 'maybe', 'no')),
  guests integer not null default 0 check (guests between 0 and 5),
  rsvp_at timestamptz,
  group_status text check (group_status in ('joined', 'no_whatsapp')),
  group_at timestamptz,
  remind_after timestamptz,
  primary key (activity_id, roster_id)
);
alter table private.event_members enable row level security;
revoke all on private.event_members from public, anon, authenticated;

create table if not exists private.lead_nudges (
  id bigserial primary key,
  activity_id text not null,
  kind text not null check (kind in ('lead', 'member')),
  by_roster uuid not null,
  target_roster uuid,
  step text,
  at timestamptz not null default now()
);
create index if not exists lead_nudges_activity on private.lead_nudges (activity_id, kind, at desc);
alter table private.lead_nudges enable row level security;
revoke all on private.lead_nudges from public, anon, authenticated;

-- Classmates who picked an event: their roster entry (when claimed) and display name.
create or replace function private.event_people(p_activity_id text)
returns table(roster_id uuid, name text, email text, wa_shared text, wa_any text)
language sql stable security definer set search_path = '' as $$
  select r.id, coalesce(r.display_name, p.name),
         nullif(btrim(coalesce(d.email, '')), ''),
         case when coalesce(d.whatsapp, false) and coalesce(d.show_phone, true) then nullif(btrim(coalesce(d.phone, '')), '') end,
         case when coalesce(d.whatsapp, false) then nullif(btrim(coalesce(d.phone, '')), '') end
    from public.people p
    left join lateral (select x.* from public.roster x where lower(x.claimed_email) = lower(p.email) and x.status = 'claimed' limit 1) r on true
    left join public.directory d on d.roster_id = r.id
   where not coalesce(p.is_test, false) and not coalesce(p.hidden, false)
     and jsonb_typeof(p.interests) = 'array' and p.interests ? p_activity_id
$$;
revoke all on function private.event_people(text) from public, anon, authenticated;

-- The signed-in classmate's relation to an event.
create or replace function private.event_access(p_activity_id text)
returns table(me uuid, picked boolean, is_lead boolean, is_org boolean)
language sql stable security definer set search_path = '' as $$
  select m.me,
         exists (select 1 from private.event_people(p_activity_id) e where e.roster_id = m.me),
         exists (select 1 from public.cluster_leads l where l.activity_id = p_activity_id and coalesce(btrim(l.lead_name), '') <> ''
                   and lower(l.lead_email) = public.app_current_email()),
         private.org_me() is not null
    from (select private.jul_me() as me) m
$$;
revoke all on function private.event_access(text) from public, anon, authenticated;

-- Where a lead is: first unfinished step, days since the last progress, and the owner's 1 / 2 / 5-day level.
create or replace function private.lead_stage(p_activity_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (select * from public.cluster_leads where activity_id = p_activity_id and coalesce(btrim(lead_name), '') <> ''),
       ep as (select * from public.event_plans where activity_id = p_activity_id order by updated_at desc nulls last limit 1),
       s as (select * from private.lead_steps where activity_id = p_activity_id),
       f as (select
               (select (event_date is not null or coalesce(btrim(venue), '') <> '') from ep) as planned,
               ((select group_made_at is not null from s) or coalesce(btrim((select chat_link from l)), '') <> '') as grouped,
               (select invited_at is not null from s) as invited,
               greatest((select created_at from l), (select updated_at from ep), (select group_made_at from s), (select invited_at from s)) as since)
  select case when not exists (select 1 from l) then null else jsonb_build_object(
    'step', case when not coalesce(f.planned, false) then 'plan' when not coalesce(f.grouped, false) then 'group' when not coalesce(f.invited, false) then 'invite' else 'done' end,
    'since', f.since,
    'days', floor(extract(epoch from (now() - f.since)) / 86400)::int,
    'level', case when coalesce(f.planned, false) and coalesce(f.grouped, false) and coalesce(f.invited, false) then 0
                  when now() - f.since >= interval '5 days' then 3
                  when now() - f.since >= interval '2 days' then 2
                  when now() - f.since >= interval '1 day' then 1 else 0 end) end
  from f
$$;
revoke all on function private.lead_stage(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- Event page
create or replace function public.event_page(p_activity_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a record; staff boolean;
begin
  select * into a from private.event_access(p_activity_id);
  if a.me is null then raise exception 'claimed name required'; end if;
  if not (a.picked or a.is_lead or a.is_org) then raise exception 'Pick this event in your plan to see its page.'; end if;
  staff := a.is_lead or a.is_org;
  return jsonb_build_object(
    'activity_id', p_activity_id,
    'lead', (select nullif(btrim(l.lead_name), '') from public.cluster_leads l where l.activity_id = p_activity_id),
    'chat_link', (select nullif(btrim(coalesce(l.chat_link, '')), '') from public.cluster_leads l where l.activity_id = p_activity_id),
    'plan', (select jsonb_build_object('status', ep.status, 'event_date', ep.event_date, 'start_time', ep.start_time, 'venue', ep.venue,
               'max_size', ep.max_size, 'cost', ep.cost, 'notes', ep.notes, 'updated_at', ep.updated_at)
               from public.event_plans ep where ep.activity_id = p_activity_id order by ep.updated_at desc nulls last limit 1),
    'role', case when a.is_lead then 'lead' when a.is_org then 'organizer' else 'member' end,
    'picked', a.picked,
    'me', (select jsonb_build_object('rsvp', m.rsvp, 'guests', m.guests, 'group_status', m.group_status)
             from private.event_members m where m.activity_id = p_activity_id and m.roster_id = a.me),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'roster_id', case when staff then e.roster_id end,
               'name', e.name, 'me', e.roster_id = a.me,
               'rsvp', m.rsvp, 'guests', coalesce(m.guests, 0),
               'group_status', case when staff then m.group_status end,
               'email', case when staff then e.email end,
               'whatsapp', case when a.is_org then e.wa_any when a.is_lead then e.wa_shared end,
               'nudged_at', case when staff then (select max(n.at) from private.lead_nudges n where n.activity_id = p_activity_id and n.kind = 'member' and n.target_roster = e.roster_id) end
             ) order by (m.rsvp = 'going') desc nulls last, lower(e.name))
        from private.event_people(p_activity_id) e
        left join private.event_members m on m.activity_id = p_activity_id and m.roster_id = e.roster_id), '[]'::jsonb),
    'counts', (select jsonb_build_object(
                 'picked', (select count(*) from private.event_people(p_activity_id)),
                 'going', count(*) filter (where m.rsvp = 'going'), 'maybe', count(*) filter (where m.rsvp = 'maybe'),
                 'no', count(*) filter (where m.rsvp = 'no'),
                 'guests', coalesce(sum(m.guests) filter (where m.rsvp = 'going'), 0),
                 'joined', count(*) filter (where m.group_status = 'joined'))
                 from private.event_members m where m.activity_id = p_activity_id
                  and m.roster_id in (select e.roster_id from private.event_people(p_activity_id) e))
  );
end $$;

create or replace function public.event_set_rsvp(p_activity_id text, p_rsvp text, p_guests integer default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from private.event_access(p_activity_id);
  if a.me is null then raise exception 'claimed name required'; end if;
  if not (a.picked or a.is_lead) then raise exception 'Pick this event in your plan first.'; end if;
  if p_rsvp is not null and p_rsvp not in ('going', 'maybe', 'no') then raise exception 'Bad answer.'; end if;
  if coalesce(p_guests, 0) not between 0 and 5 then raise exception 'Guests: 0 to 5.'; end if;
  insert into private.event_members (activity_id, roster_id, rsvp, guests, rsvp_at)
  values (p_activity_id, a.me, p_rsvp, case when p_rsvp = 'going' then coalesce(p_guests, 0) else 0 end, now())
  on conflict (activity_id, roster_id) do update set rsvp = excluded.rsvp, guests = excluded.guests, rsvp_at = now();
end $$;

-- 'joined' | 'no_whatsapp' | null (undo)
create or replace function public.event_set_group(p_activity_id text, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from private.event_access(p_activity_id);
  if a.me is null then raise exception 'claimed name required'; end if;
  if not (a.picked or a.is_lead) then raise exception 'Pick this event in your plan first.'; end if;
  if p_status is not null and p_status not in ('joined', 'no_whatsapp') then raise exception 'Bad answer.'; end if;
  insert into private.event_members (activity_id, roster_id, group_status, group_at)
  values (p_activity_id, a.me, p_status, now())
  on conflict (activity_id, roster_id) do update set group_status = excluded.group_status, group_at = now();
end $$;

create or replace function public.event_remind_later(p_activity_id text, p_days integer default 3) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from private.event_access(p_activity_id);
  if a.me is null or not a.picked then raise exception 'Pick this event in your plan first.'; end if;
  insert into private.event_members (activity_id, roster_id, remind_after)
  values (p_activity_id, a.me, now() + make_interval(days => least(greatest(coalesce(p_days, 3), 1), 14)))
  on conflict (activity_id, roster_id) do update set remind_after = excluded.remind_after;
end $$;

-- Sign-in reminder: the first event I picked that has a group link I haven't answered about (and I don't lead).
create or replace function public.event_prompt_due() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('activity_id', l.activity_id, 'lead', nullif(btrim(l.lead_name), ''), 'chat_link', btrim(l.chat_link))
    from public.cluster_leads l
   where private.jul_me() is not null
     and coalesce(btrim(l.chat_link), '') <> ''
     and lower(coalesce(l.lead_email, '')) <> coalesce(public.app_current_email(), '')
     and exists (select 1 from private.event_people(l.activity_id) e where e.roster_id = private.jul_me())
     and not exists (select 1 from private.event_members m where m.activity_id = l.activity_id and m.roster_id = private.jul_me()
                      and (m.group_status is not null or m.remind_after > now()))
   order by l.created_at limit 1
$$;

-- Lead (or organizer) records a one-by-one nudge to a classmate (counts only; the message itself goes by WhatsApp/email).
create or replace function public.event_member_nudged(p_activity_id text, p_roster_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  select * into a from private.event_access(p_activity_id);
  if a.me is null or not (a.is_lead or a.is_org) then raise exception 'Only this event''s lead or an organizer can do this.'; end if;
  if not exists (select 1 from private.event_people(p_activity_id) e where e.roster_id = p_roster_id) then raise exception 'Not in this event.'; end if;
  insert into private.lead_nudges (activity_id, kind, by_roster, target_roster) values (p_activity_id, 'member', a.me, p_roster_id);
end $$;

-- ---------------------------------------------------------------- organizers: lead progress + Nudge
create or replace function public.org_lead_progress() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.org_require('any');
begin
  return jsonb_build_object(
    'is_top', private.org_top() is not null,
    'leads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'activity_id', l.activity_id, 'lead', btrim(l.lead_name), 'lead_since', l.created_at,
        'stage', private.lead_stage(l.activity_id),
        'lead_email', nullif(btrim(coalesce(d.email, l.lead_email, '')), ''),
        'lead_whatsapp', case when coalesce(d.whatsapp, false) then nullif(btrim(coalesce(d.phone, '')), '') end,
        'last_nudge', (select jsonb_build_object('at', n.at, 'by', rr.display_name, 'step', n.step) from private.lead_nudges n
                         left join public.roster rr on rr.id = n.by_roster
                        where n.activity_id = l.activity_id and n.kind = 'lead' order by n.at desc limit 1),
        'picked', (select count(*) from private.event_people(l.activity_id)),
        'joined', (select count(*) from private.event_members m where m.activity_id = l.activity_id and m.group_status = 'joined'),
        'going', (select count(*) from private.event_members m where m.activity_id = l.activity_id and m.rsvp = 'going')
      ) order by l.created_at)
      from public.cluster_leads l
      left join public.roster r on lower(r.claimed_email) = lower(l.lead_email) and r.status = 'claimed'
      left join public.directory d on d.roster_id = r.id
     where coalesce(btrim(l.lead_name), '') <> ''), '[]'::jsonb));
end $$;

create or replace function public.org_lead_nudged(p_activity_id text, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); nm text;
begin
  select btrim(lead_name) into nm from public.cluster_leads where activity_id = p_activity_id and coalesce(btrim(lead_name), '') <> '';
  if nm is null then raise exception 'This event has no lead.'; end if;
  if p_step not in ('plan', 'group', 'invite') then raise exception 'Bad step.'; end if;
  insert into private.lead_nudges (activity_id, kind, by_roster, step) values (p_activity_id, 'lead', me, p_step);
  perform private.org_log(me, 'lead_nudge', null, nm, null, null, p_step, jsonb_build_object('activity', p_activity_id));
end $$;

revoke all on function public.event_page(text), public.event_set_rsvp(text, text, integer), public.event_set_group(text, text),
  public.event_remind_later(text, integer), public.event_prompt_due(), public.event_member_nudged(text, uuid),
  public.org_lead_progress(), public.org_lead_nudged(text, text) from public, anon;
grant execute on function public.event_page(text), public.event_set_rsvp(text, text, integer), public.event_set_group(text, text),
  public.event_remind_later(text, integer), public.event_prompt_due(), public.event_member_nudged(text, uuid),
  public.org_lead_progress(), public.org_lead_nudged(text, text) to authenticated;
