-- Throwaway LOCAL database only: stand-in tables, made-up people. Run: psql -v ON_ERROR_STOP=1 -f script/test-cluster-phones.sql
create role anon; create role authenticated; create schema private;
create table public.people (id uuid primary key default gen_random_uuid(), name text, email text, is_test boolean, hidden boolean);
create table public.roster (id uuid primary key default gen_random_uuid(), display_name text, claimed_email text, status text);
create table public.directory (roster_id uuid, phone text, whatsapp boolean, show_phone boolean);
create table private.organizers (roster_id uuid); create table private.admin_accounts (email text);
create function public.app_current_email() returns text language sql stable as $$ select nullif(current_setting('t.email', true), '') $$;
create function public.app_is_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from private.admin_accounts where email = public.app_current_email()) $$;
create function private.org_me() returns uuid language sql stable security definer as $$ select o.roster_id from private.organizers o join public.roster r on r.id = o.roster_id where lower(r.claimed_email) = public.app_current_email() and r.status = 'claimed' $$;
insert into public.roster (display_name, claimed_email, status) values ('Org','org@x.invalid','claimed'),('Hid','HID@x.invalid','claimed'),('NoPhone','np@x.invalid','claimed'),('Test','t@x.invalid','claimed'),('Gone','g@x.invalid','claimed'),('Pend','p@x.invalid','pending_review');
insert into public.people (name, email, is_test, hidden) values ('O','org@x.invalid',false,false),('H','hid@x.invalid',null,null),('N','np@x.invalid',false,false),('T','t@x.invalid',true,false),('G','g@x.invalid',false,true),('P','p@x.invalid',false,false);
insert into public.directory select id, case display_name when 'NoPhone' then ' ' else '+1 (555) 555-0100' end, display_name = 'Hid', display_name <> 'Hid' from public.roster;
insert into private.organizers select id from public.roster where display_name = 'Org'; insert into private.admin_accounts values ('admin@x.invalid');
\i supabase/migrations/20261222_cluster_phones.sql
grant usage on schema public to anon, authenticated;
set role authenticated;
do $$ declare j jsonb; e text;
begin
  foreach e in array array['org@x.invalid','admin@x.invalid'] loop
    perform set_config('t.email', e, false); j := public.org_cluster_phones();
    assert jsonb_array_length(j) = 2, e || ' should see 2';
    assert (select count(*) from jsonb_array_elements(j) x where not (x->>'shared')::boolean and (x->>'whatsapp')::boolean) = 1;
  end loop;
  foreach e in array array['hid@x.invalid','stranger@x.invalid',''] loop
    perform set_config('t.email', e, false);
    begin perform public.org_cluster_phones(); raise exception 'LEAK %', e;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role; set role anon;
do $$ begin perform public.org_cluster_phones(); raise exception 'LEAK anon'; exception when insufficient_privilege then null; end $$;
\echo cluster-phones db: all checks passed
