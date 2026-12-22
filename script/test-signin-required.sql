-- Throwaway LOCAL database only, right after script/test-name-claims.sql (uses its made-up people).
reset role; create schema extensions; create extension pgcrypto schema extensions; create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select case when nullif(current_setting('t.email', true), '') is not null then gen_random_uuid() end $$;
create function public.app_is_admin() returns boolean language sql stable as $$ select coalesce(public.app_current_email() = 'admin@x.invalid', false) $$;
create function public.app_is_test_account() returns boolean language sql stable as $$ select false $$;
create function private.jul_me() returns uuid language sql stable security definer as $$ select id from public.roster where status='claimed' and claimed_email=public.app_current_email() $$;
alter table public.people add hidden boolean not null default false;
create table public.cluster_leads (id int generated always as identity, activity_id text unique, lead_name text, lead_email text, chat_link text);
create table private.lead_steps (activity_id text primary key, intro_seen_at timestamptz, invited_at timestamptz, updated_at timestamptz);
create table public.activities (id text primary key, label text not null, suggested_by text);
create table public.cluster_resources (id uuid default gen_random_uuid(), activity_id text not null, label text not null, url text not null, suggested_by text);
create table private.maintenance_pin (pin_sha256 text);
create table private.phone_codes (code_sha256 text primary key, created_at timestamptz default now(), expires_at timestamptz, off_at timestamptz);
insert into private.phone_codes values (encode(extensions.digest('GOODCODE','sha256'),'hex'), now(), now(), null);
insert into private.maintenance_pin values (encode(extensions.digest('0000','sha256'),'hex'));
create function public.maint_jul_status(p_pin text) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if p_pin is null or not exists (
    select 1 from private.maintenance_pin where pin_sha256 = encode(extensions.digest(p_pin, 'sha256'), 'hex')
  ) then
    raise exception 'invalid pin' using errcode = '28000';
  end if;
  return '{"ok":1}'::jsonb;
end $function$;
alter table public.people enable row level security; alter table public.activities enable row level security; alter table public.cluster_resources enable row level security; alter table public.cluster_leads enable row level security;
create policy r on public.people for select using (not hidden or email = public.app_current_email()); create policy r on public.activities for select using (true); create policy r on public.cluster_resources for select using (true); create policy r on public.cluster_leads for select using (true);
create policy people_public_insert on public.people for insert with check (true); create policy activities_public_insert on public.activities for insert with check (true); create policy "cluster_resources insert" on public.cluster_resources for insert with check (true);
create policy u on public.cluster_leads for update to authenticated using (lead_email = public.app_current_email());
grant select on public.people, public.activities, public.cluster_resources to anon, authenticated; grant insert on public.activities, public.cluster_resources to anon, authenticated; grant insert (name, email) on public.people to anon, authenticated;
grant select (id, activity_id, lead_name, chat_link) on public.cluster_leads to anon, authenticated; grant update (lead_name, lead_email, chat_link) on public.cluster_leads to authenticated;
insert into public.cluster_leads (activity_id, lead_name, lead_email, chat_link) values ('napoli','Top','top@x.invalid','https://chat.whatsapp.com/DemoDemoDemoDemo12');
\i supabase/migrations/20261222_signin_required.sql
create function pg_temp.no(q text, m text default 'permission denied') returns void language plpgsql as $$ begin execute q; raise exception 'SHOULD HAVE FAILED: %', q; exception when others then if sqlerrm like 'SHOULD%' or sqlerrm not like '%'||m||'%' then raise; end if; end $$;
grant usage on schema auth to anon, authenticated;
set role anon; select set_config('t.email','',false) \g /dev/null
do $$ begin
  assert public.event_groups()->0->>'activity_id'='napoli' and public.event_groups()->0->>'chat_link' is null;
  assert (select count(*) from public.cluster_leads l where l.lead_name='Top')=1; perform pg_temp.no('select chat_link from public.cluster_leads');
  perform pg_temp.no('select public.volunteer_as_lead(''x'',''Fake'',''f@x.invalid'')'); perform pg_temp.no('insert into public.activities values (''a'',''Abc'')');
  perform pg_temp.no('insert into public.cluster_resources (activity_id,label,url) values (''a'',''Abc'',''https://x.invalid/a'')'); perform pg_temp.no('insert into public.people (name,email) values (''Z'',''z@x.invalid'')');
  perform pg_temp.no('select public.maint_jul_status(''0000'')','invalid pin'); perform pg_temp.no('select public.maint_jul_status(null)','invalid pin'); assert public.maint_jul_status('good-code') is not null;
end $$;
reset role; set role authenticated;
do $$ begin
  -- waiting for approval: can save, isn't shown, can't lead or suggest, no link
  perform set_config('t.email','stranger@x.invalid',false); insert into public.people (name,email) values ('Olga Fake','stranger@x.invalid');
  perform pg_temp.no('insert into public.people (name,email) values (''Q'',''bob@x.invalid'')','row-level security'); perform pg_temp.no('select public.volunteer_as_lead(''x'',''Fake'',''f@x.invalid'')','sign in with your class name');
  perform pg_temp.no('insert into public.activities values (''a'',''Abc'')','row-level security'); assert public.event_groups()->0->>'chat_link' is null; perform pg_temp.no('select public.maint_jul_status(''0000'')','invalid pin');
  -- classmate
  perform set_config('t.email','bob@x.invalid',false); assert not exists (select 1 from public.people where name='Olga Fake'); assert public.event_groups()->0->>'chat_link' like 'https://chat%';
  perform public.volunteer_as_lead('x','Somebody Else','other@x.invalid'); assert (select lead_name from public.cluster_leads where activity_id='x')='Bob Nofile';
  update public.cluster_leads set chat_link='https://chat.whatsapp.com/BobBobBobBobBob' where activity_id='x'; perform pg_temp.no('update public.cluster_leads set chat_link=''https://evil.invalid/abcdefghijkl'' where activity_id=''x''','group_link');
  perform pg_temp.no('update public.cluster_leads set lead_name=''Z'' where activity_id=''x''');
  insert into public.activities values ('a','Abc','Someone Else'); assert (select suggested_by from public.activities)='Bob Nofile';
  insert into public.cluster_resources (activity_id,label,url) values ('a','Map','https://x.invalid/a'); perform pg_temp.no('insert into public.cluster_resources (activity_id,label,url) values (''a'',''Abc'',''javascript:alert(1)'')','row-level security');
  perform set_config('t.email','admin@x.invalid',false); assert public.maint_jul_status(null) is not null;
end $$;
reset role;
do $$ declare c uuid; begin -- approval shows the entry
  perform set_config('t.email','top@x.invalid',false); select (x->>'id')::uuid into c from jsonb_array_elements(public.org_pending_claims()) x where x->>'email'='stranger@x.invalid';
  assert (select hidden from public.people where name='Olga Fake'); perform public.org_review_claim(c,true); assert not (select hidden from public.people where name='Olga Fake');
  update private.phone_codes set status_until=now(); perform set_config('t.email','',false); perform pg_temp.no('select public.maint_jul_status(''goodcode'')','invalid pin');
end $$;
\echo signin-required db: all checks passed
