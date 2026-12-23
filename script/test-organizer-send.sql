-- Throwaway LOCAL database only: stand-in tables, made-up people; nothing is sent. psql -v ON_ERROR_STOP=1 -f script/test-organizer-send.sql
create role anon; create role authenticated; create schema private; create schema net; create schema vault;
create table public.roster (id uuid primary key default gen_random_uuid(), display_name text, status text, claimed_email text);
create table public.directory (roster_id uuid, email text);
create table public.people (id uuid default gen_random_uuid(), email text, interests jsonb, volunteer_support boolean, is_test boolean, hidden boolean);
create table public.cluster_leads (activity_id text, lead_name text, lead_email text, chat_link text);
create table private.lead_nudges (activity_id text, kind text, by_roster uuid, step text); create table private.log (a uuid, act text, t text, d jsonb);
create function public.app_current_email() returns text language sql stable as $$ select nullif(current_setting('t.me', true), '') $$;
create function private.org_top() returns uuid language sql stable as $$ select id from public.roster where claimed_email = public.app_current_email() and display_name like 'Top%' $$;
create function private.dir_active(r public.roster) returns boolean language sql as $$ select r.status in ('claimed','unclaimed') $$;
create function private.lead_stage(a text) returns jsonb language sql as $$ select '{"step":"group"}'::jsonb $$;
create function private.org_log(uuid, text, uuid, text, text, text, text, jsonb) returns bigint language sql as $$ insert into private.log values ($1,$2,$7,$8) returning 1::bigint $$;
create table net._http_response (id bigint, status_code int); create table net.sent (id bigint generated always as identity, body jsonb, headers jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.sent (body, headers) values (body, headers) returning id $$;
create table vault.decrypted_secrets (name text, decrypted_secret text);
insert into public.roster (display_name,status,claimed_email) values ('Top "One" (Boss)','claimed','top@x.invalid'),('Lena Lead','claimed','lead@x.invalid'),('Hal Helper','claimed','help@x.invalid'),('Dee Dir','unclaimed',null),('No Mail','unclaimed',null),('Gone','memorial','gone@x.invalid');
insert into public.directory select id,'dee@x.invalid' from public.roster where display_name='Dee Dir';
insert into public.people (email,interests,volunteer_support,hidden) values ('lead@x.invalid','["beach"]',true,false),('help@x.invalid','["beach","hike"]',true,false),('top@x.invalid','["beach"]',false,false),('z@x.invalid','["beach"]',true,true);
insert into public.cluster_leads values ('beach','Lena Lead','lead@x.invalid',null);
\i supabase/migrations/20261223_organizer_send.sql
create function pg_temp.r(n text) returns uuid language sql as $$ select id from public.roster where display_name=n $$;
create function pg_temp.bad(n text, subj text default 'Hello there', b text default 'A long enough message') returns text language plpgsql as $$ begin perform public.org_send_email(pg_temp.r(n), subj, b); return 'ALLOWED'; exception when others then return sqlerrm; end $$;
do $$ declare o jsonb; x bigint; s jsonb; begin
  perform set_config('t.me','help@x.invalid',false); assert pg_temp.bad('Lena Lead') like 'Only%'; begin perform public.org_send_overview(); raise 'LEAK'; exception when insufficient_privilege then null; end;
  perform set_config('t.me','top@x.invalid',false); o := public.org_send_overview();
  assert not (o->>'ready')::boolean and pg_temp.bad('Lena Lead') like '%set up yet%'; assert o::text not like '%@%', 'no addresses';
  assert o->'events'->'beach' = '{"picked":3,"has_lead":true,"i_picked":true}', o::text; assert jsonb_array_length(o->'people')=3, o::text;
  assert (select p->'needs_group' from jsonb_array_elements(o->'people') p where p->>'name'='Lena Lead')='["beach"]' and (select p->'could_lead' from jsonb_array_elements(o->'people') p where p->>'name'='Hal Helper')='["hike"]';
  insert into vault.decrypted_secrets values ('resend_api_key','k');
  assert pg_temp.bad('No Mail') like '%no email%' and pg_temp.bad('Gone') like '%no email%' and pg_temp.bad('Top "One" (Boss)') like '%no email%' and pg_temp.bad('Lena Lead','x') like '%subject%' and pg_temp.bad('Lena Lead','Hello','hi') like '%message%';
  x := public.org_send_email(pg_temp.r('Lena Lead'), E'Beach\r\nBcc: evil@x.invalid', 'Hi Lena, have a group?', 'group', 'beach'); select body into s from net.sent;
  assert s->'to'='["lead@x.invalid"]' and s->>'reply_to'='top@x.invalid' and s->>'subject' !~ '[\r\n]' and s->>'from'='"Top One Boss (BHS87)" <organizers@mail.bhs87.com>', s::text;
  assert public.org_send_result(x)='waiting'; insert into net._http_response values (1,200); assert public.org_send_result(x)='sent'; update net._http_response set status_code=403; assert public.org_send_result(x)='failed';
  assert pg_temp.bad('Lena Lead') like '%10 minutes%'; assert (select count(*) from private.lead_nudges)=1 and (select t from private.log)='emailed Lena Lead from the site';
  assert pg_temp.bad('Dee Dir')='ALLOWED'; assert (select body->'to'->>0 from net.sent order by id desc limit 1)='dee@x.invalid';
  insert into private.organizer_emails (by_roster,to_roster) select pg_temp.r('Dee Dir'),pg_temp.r('Dee Dir') from generate_series(1,25); assert pg_temp.bad('Hal Helper') like '%25 emails%';
  perform set_config('t.me','help@x.invalid',false); assert public.org_send_result(x) is null;
end $$;
set role anon; do $$ begin perform public.org_send_overview(); raise 'LEAK'; exception when insufficient_privilege then null; end $$; reset role;
set role authenticated; do $$ begin perform private.org_send_address(null); raise 'LEAK'; exception when insufficient_privilege then null; end $$; reset role;
\echo organizer-send db: all checks passed
