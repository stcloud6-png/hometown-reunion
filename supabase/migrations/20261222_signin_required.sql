-- Security review items 3 to 6 (owner, 2026-12-22). Browsing stays open to everyone; leading, suggesting and saving need a sign-in.
-- 3. WhatsApp group links: visitors see that a group exists, only classmates with a confirmed name get the link.
revoke select (chat_link) on public.cluster_leads from anon, authenticated;
create function public.event_groups()
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('activity_id', l.activity_id,
           'chat_link', case when public.app_has_claimed_name() or public.app_is_admin() then btrim(l.chat_link) end)), '[]'::jsonb)
    from public.cluster_leads l where nullif(btrim(coalesce(l.chat_link, '')), '') is not null
$$;
revoke all on function public.event_groups() from public;
grant execute on function public.event_groups() to anon, authenticated;

-- 4. Leading an event: only with a confirmed name, always as yourself. Leads can't rename themselves; links must be WhatsApp groups.
create or replace function public.volunteer_as_lead(p_activity_id text, p_lead_name text, p_lead_email text)
returns void language plpgsql security definer set search_path to '' as $$
declare me uuid := private.jul_me(); v_name text; v_email text := public.app_current_email();
begin
  if public.app_is_test_account() then
    raise exception 'The test account cannot volunteer as a public Event Organizer.' using errcode = '42501';
  end if;
  if me is null then raise exception 'Please sign in with your class name to lead an event.'; end if;
  if coalesce(btrim(p_activity_id), '') = '' or length(p_activity_id) > 120 then raise exception 'Invalid event.'; end if;
  select display_name into v_name from public.roster where id = me;
  insert into public.cluster_leads (activity_id, lead_name, lead_email) values (p_activity_id, v_name, v_email)
  on conflict (activity_id) do update set lead_name = excluded.lead_name, lead_email = excluded.lead_email
    where public.cluster_leads.lead_name is null or btrim(public.cluster_leads.lead_name) = '';
  if not found then raise exception 'This event already has an Event Organizer.' using errcode = '23505'; end if;
  insert into private.lead_steps (activity_id) values (p_activity_id)
  on conflict (activity_id) do update set intro_seen_at = null, invited_at = null, updated_at = now();
  perform private.org_log(me, 'event_lead', null, v_name, null, null, p_activity_id, jsonb_build_object('activity', p_activity_id, 'volunteered', true));
end $$;
revoke all on function public.volunteer_as_lead(text, text, text) from public, anon;
grant execute on function public.volunteer_as_lead(text, text, text) to authenticated;
revoke update (lead_name, lead_email) on public.cluster_leads from authenticated;
alter table public.cluster_leads add constraint cluster_leads_group_link check (chat_link is null or chat_link ~* '^https://chat\.whatsapp\.com/[A-Za-z0-9_/?=&-]{10,200}$');

-- 5. Suggesting an activity or a link: only with a confirmed name, signed with that name.
revoke insert on public.activities, public.cluster_resources, public.people from anon;
drop policy activities_public_insert on public.activities;
create policy activities_classmate_insert on public.activities for insert to authenticated
  with check (not public.app_is_test_account() and (public.app_has_claimed_name() or public.app_is_admin()) and length(btrim(label)) between 2 and 80);
drop policy "cluster_resources insert" on public.cluster_resources;
create policy cluster_resources_classmate_insert on public.cluster_resources for insert to authenticated
  with check (not public.app_is_test_account() and (public.app_has_claimed_name() or public.app_is_admin())
              and length(btrim(label)) between 2 and 80 and length(url) <= 500 and url ~* '^https://[^[:space:]]{4,}$');
create function private.stamp_suggested_by()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is not null then new.suggested_by := coalesce((select display_name from public.roster where id = private.jul_me()), 'Maintenance'); end if;
  return new;
end $$;
create trigger activities_suggested_by before insert on public.activities for each row execute function private.stamp_suggested_by();
create trigger cluster_resources_suggested_by before insert on public.cluster_resources for each row execute function private.stamp_suggested_by();
-- Planner entries: signed in, with your own email. Someone still waiting for approval can save, but it isn't shown until they're approved.
drop policy people_public_insert on public.people;
create policy people_own_insert on public.people for insert to authenticated
  with check (lower(email) = public.app_current_email() or public.app_is_admin());
create function private.hide_until_approved()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is not null and not public.app_has_claimed_name() and not public.app_is_admin() then new.hidden := true; end if;
  return new;
end $$;
create trigger people_hide_until_approved before insert on public.people for each row execute function private.hide_until_approved();
create function private.show_when_approved()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  update public.people set hidden = false where id = new.person_id and hidden;
  return new;
end $$;
create trigger roster_show_when_approved after update of status on public.roster for each row
  when (new.status = 'claimed' and old.status in ('unclaimed', 'pending_review') and new.person_id is not null) execute function private.show_when_approved();

-- 6. July status: the public PIN no longer opens it. A signed-in admin, or the private temporary code (6 months, or until closed).
alter table private.phone_codes add column status_until timestamptz check (status_until <= created_at + interval '6 months');
update private.phone_codes set status_until = created_at + interval '6 months' where off_at is null;
create function private.status_ok(p_code text)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.app_is_admin() or exists (select 1 from private.phone_codes c
    where c.code_sha256 = encode(extensions.digest(upper(regexp_replace(left(coalesce(p_code, ''), 100), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex')
      and c.off_at is null and c.status_until > now())
$$;
revoke all on function private.stamp_suggested_by(), private.hide_until_approved(), private.show_when_approved(), private.status_ok(text) from public, anon, authenticated;
do $do$
declare d text := pg_get_functiondef('public.maint_jul_status(text)'::regprocedure); n text;
begin
  n := regexp_replace(d, 'if p_pin is null or not exists \(.*?\) then', 'if not private.status_ok(p_pin) then');
  if n = d or n like '%maintenance_pin%' then raise exception 'maint_jul_status not as expected'; end if;
  execute n;
end $do$;
-- Close it early:  update private.phone_codes set status_until = now();
