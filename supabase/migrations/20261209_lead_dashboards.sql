-- 2026-12-09: Lead dashboards (phase 1).
--  * Top level (manage everything): private.organizers.top_level. Organizer titles: role_title (e.g. "Media").
--  * Event leads stay in public.cluster_leads (first to volunteer = lead, automatic). New leads are logged so
--    organizers see them; the top level can assign, reassign or remove a lead.
--  * Event-lead dashboard: plan the event, WhatsApp group walkthrough, invite classmates. Progress in private.lead_steps.
--  * A sign-in question can offer leadership: organizer_questions.lead_offer maps an answer to the events it makes you lead.
-- Names and the seed rows (who is top level, Valina's lead row, Teddy's question) are data, applied separately.

alter table private.organizers add column if not exists top_level boolean not null default false;
alter table private.organizers add column if not exists role_title text;
alter table private.organizer_questions add column if not exists lead_offer jsonb;

create table if not exists private.lead_steps (
  activity_id text primary key,
  intro_seen_at timestamptz,
  group_made_at timestamptz,
  invited_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table private.lead_steps enable row level security;
revoke all on private.lead_steps from public, anon, authenticated;

-- ---------------------------------------------------------------- helpers (not callable by visitors)
create or replace function private.org_top() returns uuid
language sql stable security definer set search_path = '' as $$
  select o.roster_id from private.organizers o where o.roster_id = private.org_me() and o.top_level
$$;

create or replace function private.org_require_top() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := private.org_top();
begin
  if v is null then raise exception 'Only Ralph, John or Frank (top level) can do this.'; end if;
  return v;
end $$;

-- The signed-in person's entry (people row), by their sign-in email.
create or replace function private.lead_me() returns public.people
language sql stable security definer set search_path = '' as $$
  select p.* from public.people p
   where public.app_current_email() is not null and lower(p.email) = public.app_current_email()
     and not coalesce(p.is_test, false)
   order by p.updated_at desc nulls last limit 1
$$;

create or replace function private.lead_require(p_activity_id text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.app_is_admin() or public.app_leads_activity(p_activity_id)) then
    raise exception 'Only this event''s lead can do this.';
  end if;
end $$;

-- Make a people row the lead of an event (internal). p_force: replace an existing lead.
create or replace function private.lead_assign(p_activity_id text, p_person uuid, p_actor uuid, p_force boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare per public.people; cur public.cluster_leads;
begin
  select * into per from public.people where id = p_person and not coalesce(is_test, false);
  if per.id is null then raise exception 'Classmate not found.'; end if;
  if coalesce(btrim(per.email), '') = '' then raise exception '% has no sign-in email on the site yet, so they can''t be made lead.', per.name; end if;
  select * into cur from public.cluster_leads where activity_id = p_activity_id;
  if cur.id is not null and coalesce(btrim(cur.lead_name), '') <> '' and not p_force
     and lower(coalesce(cur.lead_email, '')) <> lower(per.email) then
    raise exception 'This event already has a lead (%).', cur.lead_name;
  end if;
  insert into public.cluster_leads (activity_id, lead_name, lead_email)
  values (p_activity_id, per.name, lower(btrim(per.email)))
  on conflict (activity_id) do update set lead_name = excluded.lead_name, lead_email = excluded.lead_email;
  insert into private.lead_steps (activity_id) values (p_activity_id)
  on conflict (activity_id) do update set intro_seen_at = null, group_made_at = case when (select chat_link from public.cluster_leads where activity_id = p_activity_id) is null then null else private.lead_steps.group_made_at end, invited_at = null, updated_at = now();
  perform private.org_log(p_actor, 'event_lead', null, per.name, null, nullif(cur.lead_name, ''), p_activity_id,
    jsonb_build_object('activity', p_activity_id, 'replaced', cur.lead_name is not null and btrim(cur.lead_name) <> ''));
end $$;

revoke all on function private.org_top(), private.org_require_top(), private.lead_me(), private.lead_require(text),
  private.lead_assign(text, uuid, uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------- volunteering (existing function, now logged)
create or replace function public.volunteer_as_lead(p_activity_id text, p_lead_name text, p_lead_email text)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_name text := btrim(coalesce(p_lead_name, ''));
  v_email text := lower(btrim(coalesce(p_lead_email, '')));
begin
  if public.app_is_test_account() then
    raise exception 'The test account cannot volunteer as a public Event Organizer.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_activity_id), '') = '' or length(p_activity_id) > 120 then raise exception 'Invalid event.'; end if;
  if v_name = '' or length(v_name) > 120 then raise exception 'Please enter your name.'; end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then raise exception 'Please enter a valid email.'; end if;
  insert into public.cluster_leads (activity_id, lead_name, lead_email)
  values (p_activity_id, v_name, v_email)
  on conflict (activity_id) do update
    set lead_name = excluded.lead_name, lead_email = excluded.lead_email
    where public.cluster_leads.lead_name is null or btrim(public.cluster_leads.lead_name) = '';
  if not found then
    raise exception 'This event already has an Event Organizer.' using errcode = '23505';
  end if;
  insert into private.lead_steps (activity_id) values (p_activity_id)
  on conflict (activity_id) do update set intro_seen_at = null, invited_at = null, updated_at = now();
  perform private.org_log(private.jul_me(), 'event_lead', null, v_name, null, null, p_activity_id,
    jsonb_build_object('activity', p_activity_id, 'volunteered', true));
end $function$;

-- ---------------------------------------------------------------- organizer status (adds top_level + title)
create or replace function public.am_i_organizer() returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare v uuid; o private.organizers; nm text; unseen jsonb;
begin
  v := private.org_me();
  if v is null then return jsonb_build_object('is_organizer', false); end if;
  select * into o from private.organizers where roster_id = v;
  select display_name into nm from public.roster where id = v;
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'by', l.actor_name, 'action', l.action,
           'name', l.target_name, 'reunion', l.reunion, 'old', l.old_value, 'new', l.new_value) order by l.id), '[]'::jsonb)
    into unseen
    from (select * from private.organizer_log
           where id > o.last_seen_log_id and actor_roster_id is distinct from v
           order by id desc limit 100) l;
  return jsonb_build_object(
    'is_organizer', true, 'name', nm, 'top_level', o.top_level, 'title', o.role_title,
    'powers', jsonb_build_object('attendance', o.can_attendance, 'rip', o.can_rip, 'names', o.can_names, 'honorary', o.can_honorary),
    'welcome_due', o.welcomed_at is null,
    'unseen', unseen,
    'organizers', (select jsonb_agg(r.display_name order by r.display_name)
                     from private.organizers x join public.roster r on r.id = x.roster_id));
end $function$;

-- ---------------------------------------------------------------- Lead dashboard (top level acts; all organizers can look)
create or replace function public.org_leads_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.org_require('any');
begin
  return jsonb_build_object(
    'can_manage', private.org_top() is not null,
    'events', coalesce((
      with ids as (
        select activity_id id from public.cluster_leads
        union select jsonb_array_elements_text(p.interests) from public.people p
         where not coalesce(p.is_test, false) and not coalesce(p.hidden, false) and jsonb_typeof(p.interests) = 'array'
        union select id from public.activities
        union select activity_id from public.event_plans)
      select jsonb_agg(jsonb_build_object(
        'activity_id', i.id,
        'lead', nullif(btrim(l.lead_name), ''),
        'lead_since', case when nullif(btrim(l.lead_name), '') is not null then l.created_at end,
        'has_chat', l.chat_link is not null and btrim(l.chat_link) <> '',
        'plan', case when ep.id is null then null else jsonb_build_object('status', ep.status, 'date', ep.event_date, 'time', ep.start_time, 'venue', ep.venue) end,
        'steps', case when s.activity_id is null then null else jsonb_build_object('intro', s.intro_seen_at is not null, 'group', s.group_made_at is not null, 'invited', s.invited_at is not null) end,
        'interested', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'lead', coalesce(p.volunteer_lead, false), 'helps', coalesce(p.volunteer_support, false), 'can_lead', coalesce(btrim(p.email), '') <> '') order by p.name), '[]'::jsonb)
                        from public.people p
                       where not coalesce(p.is_test, false) and not coalesce(p.hidden, false)
                         and jsonb_typeof(p.interests) = 'array' and p.interests ? i.id)
      ) order by i.id)
      from ids i
      left join public.cluster_leads l on l.activity_id = i.id
      left join public.event_plans ep on ep.activity_id = i.id
      left join private.lead_steps s on s.activity_id = i.id
      where i.id is not null), '[]'::jsonb),
    'organizers', (select jsonb_agg(jsonb_build_object('roster_id', o.roster_id, 'name', r.display_name, 'title', o.role_title,
                     'top_level', o.top_level, 'me', o.roster_id = me) order by o.top_level desc, r.display_name)
                     from private.organizers o join public.roster r on r.id = o.roster_id)
  );
end $$;

create or replace function public.org_set_event_lead(p_activity_id text, p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require_top(); cur public.cluster_leads;
begin
  if coalesce(btrim(p_activity_id), '') = '' or length(p_activity_id) > 120 then raise exception 'Invalid event.'; end if;
  if p_person is null then
    select * into cur from public.cluster_leads where activity_id = p_activity_id;
    if cur.id is null or coalesce(btrim(cur.lead_name), '') = '' then return; end if;
    update public.cluster_leads set lead_name = null, lead_email = null where activity_id = p_activity_id;
    perform private.org_log(me, 'event_lead', null, cur.lead_name, null, cur.lead_name, null, jsonb_build_object('activity', p_activity_id, 'removed', true));
    return;
  end if;
  perform private.lead_assign(p_activity_id, p_person, me, true);
end $$;

create or replace function public.org_set_organizer(p_roster_id uuid, p_title text, p_top_level boolean, p_remove boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require_top(); r public.roster; o private.organizers; t text := nullif(left(btrim(coalesce(p_title, '')), 40), '');
begin
  select * into r from public.roster where id = p_roster_id;
  if r.id is null then raise exception 'Classmate not found.'; end if;
  select * into o from private.organizers where roster_id = p_roster_id;
  if coalesce(p_remove, false) then
    if o.roster_id is null then return; end if;
    if p_roster_id = me then raise exception 'You can''t remove yourself.'; end if;
    if o.top_level then raise exception 'Take away top level first.'; end if;
    delete from private.organizers where roster_id = p_roster_id;
    delete from private.poll_approvers where roster_id = p_roster_id;
    perform private.org_log(me, 'organizer_role', p_roster_id, r.display_name, null, o.role_title, 'removed', null);
    return;
  end if;
  if o.roster_id is null then
    if r.status <> 'claimed' then raise exception '% hasn''t signed in with their class name yet, so they can''t be an organizer.', r.display_name; end if;
    insert into private.organizers (roster_id, can_attendance, can_rip, can_names, can_honorary, role_title, top_level)
    values (p_roster_id, true, true, true, true, t, coalesce(p_top_level, false));
    if coalesce(p_top_level, false) then insert into private.poll_approvers (roster_id) values (p_roster_id) on conflict do nothing; end if;
    perform private.org_log(me, 'organizer_role', p_roster_id, r.display_name, null, null, case when p_top_level then 'added (top level)' else 'added' end || coalesce(': ' || t, ''), null);
    return;
  end if;
  if p_roster_id = me and not coalesce(p_top_level, true) then raise exception 'You can''t take away your own top level.'; end if;
  update private.organizers set role_title = t, top_level = coalesce(p_top_level, top_level) where roster_id = p_roster_id;
  if coalesce(p_top_level, o.top_level) then
    insert into private.poll_approvers (roster_id) values (p_roster_id) on conflict do nothing;
  elsif o.top_level then
    delete from private.poll_approvers where roster_id = p_roster_id;
  end if;
  if t is distinct from o.role_title or coalesce(p_top_level, o.top_level) <> o.top_level then
    perform private.org_log(me, 'organizer_role', p_roster_id, r.display_name, null,
      concat_ws(' · ', o.role_title, case when o.top_level then 'top level' end),
      coalesce(concat_ws(' · ', t, case when coalesce(p_top_level, o.top_level) then 'top level' end), 'organizer'), null);
  end if;
end $$;

-- ---------------------------------------------------------------- Event-lead dashboard (anyone who leads an event)
create or replace function public.lead_my_events() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.app_current_email() is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'activity_id', l.activity_id,
      'lead_name', l.lead_name,
      'chat_link', l.chat_link,
      'plan', case when ep.id is null then null else jsonb_build_object('status', ep.status, 'event_date', ep.event_date, 'start_time', ep.start_time,
                'venue', ep.venue, 'max_size', ep.max_size, 'cost', ep.cost, 'notes', ep.notes) end,
      'steps', jsonb_build_object('intro', s.intro_seen_at is not null, 'group', s.group_made_at is not null or (l.chat_link is not null and btrim(l.chat_link) <> ''), 'invited', s.invited_at is not null),
      'people', (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'helps', coalesce(p.volunteer_support, false),
                    'slots', case when jsonb_typeof(p.pill_slots -> l.activity_id) = 'array' then p.pill_slots -> l.activity_id else '[]'::jsonb end) order by p.name), '[]'::jsonb)
                   from public.people p
                  where not coalesce(p.is_test, false) and not coalesce(p.hidden, false)
                    and jsonb_typeof(p.interests) = 'array' and p.interests ? l.activity_id
                    and lower(coalesce(p.email, '')) <> lower(l.lead_email)),
      'helpers_contact', (select jsonb_agg(r.display_name order by r.display_name) from private.organizers o join public.roster r on r.id = o.roster_id where o.top_level)
    ) order by l.created_at)
    from public.cluster_leads l
    left join public.event_plans ep on ep.activity_id = l.activity_id
    left join private.lead_steps s on s.activity_id = l.activity_id
    where lower(l.lead_email) = public.app_current_email() and coalesce(btrim(l.lead_name), '') <> ''), '[]'::jsonb);
end $$;

create or replace function public.lead_save_plan(p_activity_id text, p_date date, p_time text, p_venue text, p_max integer, p_cost text, p_notes text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.lead_require(p_activity_id);
  if p_date is not null and (p_date < date '2026-12-01' or p_date > date '2027-12-31') then raise exception 'Please pick a date in 2027.'; end if;
  if p_max is not null and (p_max < 1 or p_max > 500) then raise exception 'Group size should be between 1 and 500.'; end if;
  insert into public.event_plans (activity_id, status, event_date, start_time, venue, max_size, cost, notes)
  values (p_activity_id, 'open', p_date, nullif(left(btrim(coalesce(p_time, '')), 60), ''), nullif(left(btrim(coalesce(p_venue, '')), 160), ''),
          p_max, nullif(left(btrim(coalesce(p_cost, '')), 80), ''), nullif(left(btrim(coalesce(p_notes, '')), 1000), ''))
  on conflict (activity_id) do update set
    event_date = excluded.event_date, start_time = excluded.start_time, venue = excluded.venue,
    max_size = excluded.max_size, cost = excluded.cost, notes = excluded.notes, status = 'open';
end $$;

create or replace function public.lead_set_chat_link(p_activity_id text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
declare v text := nullif(btrim(coalesce(p_link, '')), '');
begin
  perform private.lead_require(p_activity_id);
  if v is not null and v !~* '^https://(chat\.whatsapp\.com|wa\.me|whatsapp\.com)/' then
    raise exception 'Please paste the WhatsApp invite link (it starts with https://chat.whatsapp.com/).';
  end if;
  if v is not null and length(v) > 300 then raise exception 'That link is too long.'; end if;
  update public.cluster_leads set chat_link = v where activity_id = p_activity_id;
  insert into private.lead_steps (activity_id, group_made_at) values (p_activity_id, case when v is null then null else now() end)
  on conflict (activity_id) do update set group_made_at = case when v is null then null else coalesce(private.lead_steps.group_made_at, now()) end, updated_at = now();
end $$;

create or replace function public.lead_mark_step(p_activity_id text, p_step text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.lead_require(p_activity_id);
  if p_step not in ('intro', 'invited', 'reset') then raise exception 'Unknown step.'; end if;
  insert into private.lead_steps (activity_id) values (p_activity_id) on conflict (activity_id) do nothing;
  update private.lead_steps set
    intro_seen_at = case when p_step = 'intro' then coalesce(intro_seen_at, now()) when p_step = 'reset' then null else intro_seen_at end,
    invited_at = case when p_step = 'invited' then coalesce(invited_at, now()) when p_step = 'reset' then null else invited_at end,
    updated_at = now()
  where activity_id = p_activity_id;
end $$;

create or replace function public.lead_step_down(p_activity_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare cur public.cluster_leads;
begin
  select * into cur from public.cluster_leads where activity_id = p_activity_id and lower(lead_email) = public.app_current_email();
  if cur.id is null then raise exception 'You''re not the lead of this event.'; end if;
  update public.cluster_leads set lead_name = null, lead_email = null where id = cur.id;
  perform private.org_log(private.jul_me(), 'event_lead', null, cur.lead_name, null, cur.lead_name, null, jsonb_build_object('activity', p_activity_id, 'stepped_down', true));
end $$;

-- ---------------------------------------------------------------- sign-in question that can make you a lead
create or replace function public.org_answer_question(p_key text, p_answer text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $function$
declare me uuid := private.jul_me(); q private.organizer_questions; d private.event_details; loc text; per public.people; act text;
begin
  if me is null then raise exception 'claimed name required'; end if;
  select * into q from private.organizer_questions where key = p_key and roster_id = me;
  if q.key is null then raise exception 'question not found'; end if;
  if q.sets_detail is not null then
    loc := nullif(left(btrim(coalesce(p_note, '')), 160), '');
    if loc is null then raise exception 'please type the location'; end if;
    select * into d from private.event_details where key = q.sets_detail;
    update private.event_details set location = loc, updated_by = me, updated_at = now() where key = q.sets_detail;
    update private.organizer_questions set answer = left(btrim(p_answer), 200), note = loc, answered_at = now() where sets_detail = q.sets_detail and (answer is null or (key = p_key and roster_id = me));
    perform private.org_log(me, 'event_detail', null, d.label, 'jul2027', coalesce(d.location, 'location TBA'), loc);
    return;
  end if;
  if q.lead_offer is not null and jsonb_typeof(q.lead_offer -> btrim(p_answer)) = 'array' then
    per := private.lead_me();
    if per.id is null then raise exception 'Please save your entry on the site first, then try again.'; end if;
    for act in select jsonb_array_elements_text(q.lead_offer -> btrim(p_answer)) loop
      perform private.lead_assign(act, per.id, me, false);
    end loop;
  end if;
  update private.organizer_questions set answer = left(btrim(p_answer), 200), note = nullif(left(btrim(coalesce(p_note,'')), 500), ''), answered_at = now() where key = p_key and roster_id = me;
end $function$;

-- ---------------------------------------------------------------- grants
revoke all on function public.org_leads_overview(), public.org_set_event_lead(text, uuid), public.org_set_organizer(uuid, text, boolean, boolean),
  public.lead_my_events(), public.lead_save_plan(text, date, text, text, integer, text, text), public.lead_set_chat_link(text, text),
  public.lead_mark_step(text, text), public.lead_step_down(text) from public, anon;
grant execute on function public.org_leads_overview(), public.org_set_event_lead(text, uuid), public.org_set_organizer(uuid, text, boolean, boolean),
  public.lead_my_events(), public.lead_save_plan(text, date, text, text, integer, text, text), public.lead_set_chat_link(text, text),
  public.lead_mark_step(text, text), public.lead_step_down(text) to authenticated;
