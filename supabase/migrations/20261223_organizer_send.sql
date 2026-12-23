-- "Send" for the top-level organizers (owner, 2026-12-22): email one classmate from bhs87.com; replies go to the organizer.
-- Sent through Resend with the Vault key resend_api_key (never in this repo). Addresses never reach the page.
-- One person per email, 25 a day for everyone together, not twice to the same person within 10 minutes. The text isn't stored.
-- New objects only. Rollback: drop function public.org_send_overview(), public.org_send_email(uuid,text,text,text,text), public.org_send_result(bigint), private.org_send_address(uuid); drop table private.organizer_emails;
create table private.organizer_emails (
  id bigint generated always as identity primary key, by_roster uuid not null, to_roster uuid not null,
  topic text, request_id bigint, at timestamptz not null default now()
);
create index organizer_emails_at on private.organizer_emails (at desc);
alter table private.organizer_emails enable row level security;
revoke all on private.organizer_emails from public, anon, authenticated;

-- The email they sign in with, otherwise the one in the Class Directory.
create function private.org_send_address(p_roster uuid)
returns text language sql stable security definer set search_path to '' as $$
  select lower(coalesce(nullif(btrim(r.claimed_email), ''), nullif(btrim(d.email), '')))
    from public.roster r left join public.directory d on d.roster_id = r.id where r.id = p_roster and private.dir_active(r)
$$;

create function public.org_send_overview()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := private.org_top();
begin
  if me is null then raise exception 'Only Ralph, John and Frank can send from the site.' using errcode = '42501'; end if;
  return (
    with picks as (
      select p.id, lower(p.email) as email, coalesce(p.volunteer_support, false) as helps, i.a as activity
        from public.people p, jsonb_array_elements_text(case when jsonb_typeof(p.interests) = 'array' then p.interests else '[]'::jsonb end) i(a)
       where not coalesce(p.is_test, false) and not coalesce(p.hidden, false)
    ), leads as (
      select activity_id, lower(lead_email) as email, nullif(btrim(coalesce(chat_link, '')), '') is not null as has_group
        from public.cluster_leads where coalesce(btrim(lead_name), '') <> ''
    ), folks as (
      select r.id, r.display_name, private.org_send_address(r.id) as email from public.roster r where private.dir_active(r) and r.id <> me
    )
    select jsonb_build_object(
      'ready', exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key' and btrim(coalesce(decrypted_secret, '')) <> ''),
      'left_today', greatest(0, 25 - (select count(*) from private.organizer_emails where at > now() - interval '1 day')),
      'events', (select coalesce(jsonb_object_agg(x.activity, x.o), '{}'::jsonb) from (
        select a.activity, jsonb_build_object('picked', (select count(distinct id) from picks where activity = a.activity),
                 'has_lead', exists (select 1 from leads l where l.activity_id = a.activity),
                 'i_picked', exists (select 1 from picks where activity = a.activity and email = public.app_current_email())) as o
          from (select activity from picks union select activity_id from leads) a) x),
      'people', (select coalesce(jsonb_agg(jsonb_build_object('roster_id', f.id, 'name', f.display_name,
                 'needs_group', (select coalesce(jsonb_agg(l.activity_id order by l.activity_id), '[]'::jsonb) from leads l where l.email = f.email and not l.has_group),
                 'could_lead', (select coalesce(jsonb_agg(distinct k.activity), '[]'::jsonb) from picks k where k.email = f.email and k.helps
                                   and not exists (select 1 from leads l where l.activity_id = k.activity)),
                 'last_emailed', (select max(e.at) from private.organizer_emails e where e.to_roster = f.id)) order by lower(f.display_name)), '[]'::jsonb)
               from folks f where f.email is not null)));
end $$;

create function public.org_send_email(p_roster_id uuid, p_subject text, p_body text, p_topic text default null, p_activity_id text default null)
returns bigint language plpgsql security definer set search_path to '' as $$
declare me uuid := private.org_top(); k text; addr text; nm text; my_name text; safe text; lid bigint; rid bigint; subj text; txt text := btrim(coalesce(p_body, ''));
begin
  if me is null then raise exception 'Only Ralph, John and Frank can send from the site.' using errcode = '42501'; end if;
  subj := btrim(regexp_replace(coalesce(p_subject, ''), '[[:cntrl:]]+', ' ', 'g'));
  if length(subj) not between 3 and 150 then raise exception 'Please add a subject (up to 150 characters).'; end if;
  if length(txt) not between 10 and 5000 then raise exception 'Please write a message (up to 5,000 characters).'; end if;
  addr := private.org_send_address(p_roster_id);
  if addr is null or p_roster_id = me then raise exception 'We have no email for that classmate.'; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if nullif(btrim(coalesce(k, '')), '') is null then raise exception 'Sending from the site isn''t set up yet.'; end if;
  perform pg_advisory_xact_lock(hashtext('organizer_emails'));
  if (select count(*) from private.organizer_emails where at > now() - interval '1 day') >= 25 then raise exception 'That''s 25 emails today, the most the site sends for organizers. Please try again tomorrow.'; end if;
  if exists (select 1 from private.organizer_emails where to_roster = p_roster_id and at > now() - interval '10 minutes') then raise exception 'This classmate was emailed in the last 10 minutes.'; end if;
  select display_name into nm from public.roster where id = p_roster_id;
  select display_name into my_name from public.roster where id = me;
  safe := btrim(regexp_replace(regexp_replace(my_name, '[^[:alpha:] .''-]+', ' ', 'g'), ' +', ' ', 'g'));
  insert into private.organizer_emails (by_roster, to_roster, topic) values (me, p_roster_id, left(p_topic, 40)) returning id into lid;
  rid := net.http_post(url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || btrim(k), 'Idempotency-Key', 'bhs87-send-' || lid),
    body := jsonb_build_object('from', '"' || safe || ' (BHS87)" <organizers@mail.bhs87.com>', 'to', jsonb_build_array(addr),
      'reply_to', public.app_current_email(), 'subject', subj,
      'text', txt || E'\n\n--\nSent by ' || my_name || E' from bhs87.com. Just reply to reach ' || split_part(my_name, ' ', 1) || '.'));
  update private.organizer_emails set request_id = rid where id = lid;
  perform private.org_log(me, 'message', p_roster_id, nm, null, null, 'emailed ' || nm || ' from the site', jsonb_build_object('channel', 'site', 'topic', left(p_topic, 40)));
  -- Counts as a nudge when it's about an event this person leads.
  if p_activity_id is not null and exists (select 1 from public.cluster_leads l join public.roster r on r.id = p_roster_id where l.activity_id = p_activity_id and lower(l.lead_email) = lower(r.claimed_email)) then
    insert into private.lead_nudges (activity_id, kind, by_roster, step) values (p_activity_id, 'lead', me, private.lead_stage(p_activity_id) ->> 'step');
  end if;
  return lid;
end $$;

-- 'waiting', 'sent' (accepted by the email service) or 'failed'. Only the sender can ask.
create function public.org_send_result(p_id bigint)
returns text language sql stable security definer set search_path to '' as $$
  select case when r.id is null and e.at < now() - interval '2 minutes' then 'failed' when r.id is null then 'waiting' when r.status_code between 200 and 299 then 'sent' else 'failed' end
    from private.organizer_emails e left join net._http_response r on r.id = e.request_id where e.id = p_id and e.by_roster = private.org_top()
$$;
revoke all on function private.org_send_address(uuid), public.org_send_overview(), public.org_send_email(uuid, text, text, text, text), public.org_send_result(bigint) from public, anon, authenticated;
grant execute on function public.org_send_overview(), public.org_send_email(uuid, text, text, text, text), public.org_send_result(bigint) to authenticated;
