-- Email notices to organizers (owner, 2026-12-22): "something is waiting for you on bhs87.com". Counts only, never names or details.
-- Sent through Resend from the database. Does nothing until the key is in Vault under the name resend_api_key (never in this repo).
-- Checked every 15 minutes, 8 AM to 9 PM Eastern. Each item is mentioned once per person. At most 40 emails a day,
-- so the free plan's 100 a day stay available for sign-in links.
-- Pause:    select cron.unschedule('organizer-email');
-- Rollback: also drop function private.organizer_email_run(timestamptz), private.organizer_email_items(); drop table private.organizer_email_sent, private.organizer_email_log;
create table private.organizer_email_log (
  id bigint generated always as identity primary key, email text not null, request_id bigint, sent_at timestamptz not null default now(),
  items integer not null, result text not null default 'sent' check (result in ('sent','ok','failed'))
);
create table private.organizer_email_sent (
  email text not null, kind text not null, item text not null, log_id bigint not null references private.organizer_email_log(id) on delete cascade,
  primary key (email, kind, item)
);
alter table private.organizer_email_log enable row level security;
alter table private.organizer_email_sent enable row level security;
revoke all on private.organizer_email_log, private.organizer_email_sent from public, anon, authenticated;

-- Who should hear about what: only people who can act on it.
create function private.organizer_email_items()
returns table (email text, kind text, item text) language sql stable security definer set search_path to '' as $$
  with org as (select lower(r.claimed_email) as email, o.* from private.organizers o join public.roster r on r.id = o.roster_id
                where r.status = 'claimed' and r.claimed_email is not null)
  select g.email, 'names', c.id::text from private.name_claims c join org g on g.can_names
     and (g.top_level or not exists (select 1 from private.organizers x where x.roster_id = c.roster_id)) where c.status = 'pending'
  union all select g.email, 'names', r.id::text from public.roster r join org g on g.can_names where r.status = 'pending_review'
  union all select lower(a.email), 'photos', m.id::text from public.missing_photos m cross join private.admin_accounts a where m.status = 'pending'
  union all select g.email, 'media', q.id from (select 'm' || id::text as id from private.media_items where status = 'pending'
                union all select 'p' || id::text from private.memorial_photos where status = 'pending'
                union all select 'k' || key from private.memorials where photo_status = 'pending') q join org g on g.top_level or g.role_title ilike 'media%'
  union all select g.email, 'words', t.id::text from private.memorial_tributes t join org g on true where t.status = 'pending'
  union all select g.email, 'passing', p.id::text from private.passing_reports p join org g on g.can_rip where p.status = 'new'
  union all select g.email, 'faces', s.id::text from private.group_photo_suggestions s join org g on true where s.status = 'pending'
  union all select lower(r.claimed_email), 'shirts', q.id::text from private.tshirt_requests q join private.tshirt_managers t on t.reunion = q.reunion
                join public.roster r on r.id = t.roster_id and r.status = 'claimed' and r.claimed_email is not null where q.status = 'pending'
  -- An event with no progress for 5 days or more: top level, at most once a week.
  union all select g.email, 'leads', l.activity_id || ':' || to_char(now(), 'IYYY-IW') from public.cluster_leads l join org g on g.top_level
                where (private.lead_stage(l.activity_id) ->> 'level')::int >= 3
$$;

create function private.organizer_email_run(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path to '' as $$
declare k text; p record; n integer := 0; lid bigint; rid bigint; lines text; total integer; plain text;
begin
  -- Results of earlier emails. A failed one is taken back so its items are sent again.
  update private.organizer_email_log g set result = case when r.status_code between 200 and 299 then 'ok' else 'failed' end
    from net._http_response r where r.id = g.request_id and g.result = 'sent';
  delete from private.organizer_email_sent s using private.organizer_email_log g where g.id = s.log_id and g.result = 'failed';

  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if nullif(btrim(coalesce(k, '')), '') is null then return 0; end if;
  if extract(hour from p_now at time zone 'America/New_York') not between 8 and 20 then return 0; end if;
  if (select count(*) from private.organizer_email_log where result = 'failed' and sent_at > p_now - interval '1 day') >= 9 then return 0; end if;

  for p in select i.email, array_agg(i.kind) kinds, count(*)::int items from private.organizer_email_items() i
            where not exists (select 1 from private.organizer_email_sent s where s.email = i.email and s.kind = i.kind and s.item = i.item)
            group by i.email order by i.email loop
    exit when (select count(*) from private.organizer_email_log where sent_at > p_now - interval '1 day') >= 40;
    -- Everything waiting for this person, not only what's new.
    select string_agg(t.c || ' ' || case t.kind
             when 'names' then case t.c when 1 then 'person asking to be confirmed (Organizers, New names)' else 'people asking to be confirmed (Organizers, New names)' end
             when 'photos' then case t.c when 1 then 'Missing Photos picture to approve (Maintenance, Admin sign-in)' else 'Missing Photos pictures to approve (Maintenance, Admin sign-in)' end
             when 'media' then case t.c when 1 then 'photo or video to approve' else 'photos or videos to approve' end
             when 'words' then case t.c when 1 then 'In Memory message to approve' else 'In Memory messages to approve' end
             when 'passing' then case t.c when 1 then 'report about a classmate to check' else 'reports about classmates to check' end
             when 'faces' then case t.c when 1 then 'name for a class photo to check' else 'names for class photos to check' end
             when 'shirts' then case t.c when 1 then 'T-shirt request to answer' else 'T-shirt requests to answer' end
             when 'leads' then case t.c when 1 then 'event lead who could use a hand (Organizers, Leads & roles)' else 'event leads who could use a hand (Organizers, Leads & roles)' end
           end, E'\n' order by t.kind), sum(t.c)::int into lines, total
      from (select kind, count(*)::int c from private.organizer_email_items() where email = p.email group by kind) t;
    plain := 'Hi,' || E'\n\nThis is waiting for you on bhs87.com:\n\n' || regexp_replace(lines, '^', '- ', 'gn')
             || E'\n\nPlease sign in when you have a minute: https://bhs87.com\n\nYou''re getting this because you help run the class site. Nobody reads replies to this address. To stop these emails, tell John, Ralph or Frank.\n';
    insert into private.organizer_email_log (email, items, sent_at) values (p.email, p.items, p_now) returning id into lid;
    rid := net.http_post(url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || btrim(k), 'Idempotency-Key', 'bhs87-org-' || lid),
      body := jsonb_build_object('from', 'BHS87 <notices@mail.bhs87.com>', 'to', jsonb_build_array(p.email),
        'subject', case when total = 1 then 'BHS87: 1 thing is waiting for you' else 'BHS87: ' || total || ' things are waiting for you' end, 'text', plain));
    update private.organizer_email_log set request_id = rid where id = lid;
    insert into private.organizer_email_sent (email, kind, item, log_id)
      select i.email, i.kind, i.item, lid from private.organizer_email_items() i where i.email = p.email on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.organizer_email_items(), private.organizer_email_run(timestamptz) from public, anon, authenticated;
select cron.schedule('organizer-email', '*/15 * * * *', 'select private.organizer_email_run()');
