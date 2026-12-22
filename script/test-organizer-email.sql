-- Throwaway LOCAL database only: stand-in tables, made-up people; nothing is sent. psql -v ON_ERROR_STOP=1 -f script/test-organizer-email.sql
create role anon; create role authenticated; create schema private; create schema net; create schema vault; create schema cron;
create table public.roster (id uuid primary key default gen_random_uuid(), display_name text, status text, claimed_email text);
create table private.organizers (roster_id uuid, can_names boolean, can_rip boolean, top_level boolean, role_title text);
create table private.name_claims (id uuid default gen_random_uuid(), roster_id uuid, status text); create table private.admin_accounts (email text);
create table public.missing_photos (id uuid default gen_random_uuid(), status text); create table private.media_items (id uuid default gen_random_uuid(), status text);
create table private.memorial_photos (id uuid, status text); create table private.memorials (key text, photo_status text); create table private.memorial_tributes (id uuid default gen_random_uuid(), status text);
create table private.passing_reports (id uuid, status text); create table private.group_photo_suggestions (id uuid, status text); create table private.tshirt_requests (id bigint, reunion text, status text); create table private.tshirt_managers (reunion text, roster_id uuid);
create table public.cluster_leads (activity_id text); create function private.lead_stage(a text) returns jsonb language sql as $$ select jsonb_build_object('level', case a when 'stuck' then 3 else 1 end) $$;
create table net._http_response (id bigint, status_code int); create table net.sent (id bigint generated always as identity, url text, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.sent (url, body, headers) values (url, body, headers) returning id $$;
create table vault.decrypted_secrets (name text, decrypted_secret text); create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
insert into public.roster (display_name,status,claimed_email) values ('Top','claimed','Top@x.invalid'),('Org','claimed','org@x.invalid'),('Waiting Org','unclaimed',null),('Plain','claimed','plain@x.invalid');
insert into private.organizers select id, true, true, display_name='Top', null from public.roster where display_name<>'Plain'; insert into private.admin_accounts values ('admin@x.invalid');
insert into public.cluster_leads values ('fine');
\i supabase/migrations/20261222_organizer_email.sql
create function pg_temp.run(t text default '2026-12-23 12:00-05') returns int language sql as $$ select private.organizer_email_run(t::timestamptz) $$;
do $$ declare b text; begin
  insert into private.name_claims (roster_id,status) select id,'pending' from public.roster where display_name='Waiting Org';
  assert pg_temp.run()=0, 'no key: silent'; insert into vault.decrypted_secrets values ('resend_api_key','test-key');
  assert pg_temp.run('2026-12-23 23:00-05')=0, 'night'; assert pg_temp.run('2026-12-23 07:30-05')=0, 'early';
  assert pg_temp.run()=1, 'organizer name: top level only'; assert (select body->'to'->>0 from net.sent)='top@x.invalid';
  assert pg_temp.run()=0, 'told once';
  insert into private.memorial_tributes (status) values ('pending'); insert into public.missing_photos (status) values ('pending');
  assert pg_temp.run()=3, 'both organizers and the admin'; assert not exists (select 1 from net.sent where body::text like '%plain@%' or body::text ilike '%waiting org%');
  select body->>'text' into b from net.sent where body->'to'->>0='top@x.invalid' order by id desc limit 1; assert b like '%- 1 person asking%' and b like '%- 1 In Memory message%', b;
  assert (select headers->>'Authorization' from net.sent limit 1)='Bearer test-key';
  -- a failed email is sent again, a delivered one isn't
  insert into net._http_response select id, case when body->'to'->>0='admin@x.invalid' then 500 else 200 end from net.sent; assert pg_temp.run()=1; assert (select body->'to'->>0 from net.sent order by id desc limit 1)='admin@x.invalid';
  insert into public.cluster_leads values ('stuck'); assert pg_temp.run()=1; assert pg_temp.run()=0;
  -- daily cap
  insert into private.organizer_email_log (email,items,sent_at) select 'x',1,'2026-12-23 11:00-05' from generate_series(1,40); insert into private.memorial_tributes (status) values ('pending'); assert pg_temp.run()=0; assert pg_temp.run('2026-12-25 12:00-05')=2;
end $$;
set role authenticated; do $$ begin perform private.organizer_email_run(); raise exception 'LEAK'; exception when insufficient_privilege then null; end $$; reset role;
\echo organizer-email db: all checks passed
select body->>'subject' as subject, body->>'text' as text from net.sent where body->'to'->>0='top@x.invalid' order by id desc limit 1;
