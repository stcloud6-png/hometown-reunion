-- Throwaway LOCAL database only: stand-in tables, made-up people. psql -v ON_ERROR_STOP=1 -f script/test-name-claims.sql
create role anon; create role authenticated; create schema private; create schema storage;
create table public.people (id uuid primary key default gen_random_uuid(), name text, email text);
create table public.yearbook_names (name text, page int, box jsonb, categories text[] default '{}');
create table public.roster (id uuid primary key default gen_random_uuid(), display_name text, search_names text[] default '{}', sources text[] default '{}', yearbook_name text, yearbook_confirmed boolean default false, status text default 'unclaimed', claimed_email text, person_id uuid unique references public.people(id));
create table public.directory (roster_id uuid, email text); create table private.directory_emails (roster_id uuid, email text, status text);
create table private.organizers (roster_id uuid, can_names boolean, top_level boolean);
create table public.missing_photos (id uuid primary key default gen_random_uuid(), roster_id uuid, storage_path text, status text, uploaded_by text, created_at timestamptz default now(), reviewed_at timestamptz);
create table storage.objects (bucket_id text, name text); create table private.organizer_log (action text, name text, old text, new text, actor uuid);
create function public.app_current_email() returns text language sql stable as $$ select nullif(current_setting('t.email', true), '') $$;
create function private.org_me() returns uuid language sql stable security definer as $$ select o.roster_id from private.organizers o join public.roster r on r.id=o.roster_id where r.status='claimed' and r.claimed_email = public.app_current_email() $$;
create function private.org_top() returns uuid language sql stable security definer as $$ select roster_id from private.organizers where roster_id=private.org_me() and top_level $$;
create function private.org_require(p text) returns uuid language plpgsql stable security definer as $$ begin if private.org_me() is null then raise exception 'organizer only'; end if; return private.org_me(); end $$;
create function private.org_log(a uuid, b text, c uuid, d text, e text, f text, g text, h jsonb default null) returns bigint language sql security definer as $$ insert into private.organizer_log values (b,d,f,g,a) returning 1::bigint $$;
create function public.claim_roster_name(p_roster_id uuid) returns void language sql as $$ $$;
insert into public.yearbook_names values ('Amy Onfile',1),('Yb Only',2),('Gone Person',3);
insert into public.roster (display_name, status, claimed_email) values ('Top','claimed','top@x.invalid'),('Org','claimed','org@x.invalid'),('Old Pending','pending_review','oldp@x.invalid');
insert into public.roster (display_name) values ('Amy Onfile'),('Bob Nofile'),('Olga Organizer'),('Cy Linked'),('Di Open');
insert into private.organizers select id, true, display_name='Top' from public.roster where display_name in ('Top','Org','Olga Organizer');
insert into public.directory select id, 'Amy@X.invalid' from public.roster where display_name='Amy Onfile';
insert into private.directory_emails select id, 'cy@x.invalid', 'linked' from public.roster where display_name='Cy Linked';
insert into private.directory_emails select id, 'di@x.invalid', 'open' from public.roster where display_name='Di Open';
insert into public.people (name,email) values ('B','bob@x.invalid');
\i supabase/migrations/20261222_name_claims.sql
create function pg_temp.id(n text) returns uuid language sql security definer as $$ select id from public.roster where display_name=n $$;
create function pg_temp.st(n text) returns text language sql security definer as $$ select status||'/'||coalesce(claimed_email,'-') from public.roster where display_name=n $$;
create function pg_temp.as_(e text) returns void language sql as $$ select set_config('t.email', e, false) $$;
create function pg_temp.fails(q text, m text) returns void language plpgsql as $$ begin execute q; raise exception 'SHOULD HAVE FAILED: %', q; exception when others then if sqlerrm like 'SHOULD%' or sqlerrm not like '%'||m||'%' then raise; end if; end $$;
grant usage on schema public to anon, authenticated;
set role authenticated;
do $$ declare c uuid; begin
  -- email on file: straight through
  perform pg_temp.as_('amy@x.invalid'); assert public.claim_roster_name(pg_temp.id('Amy Onfile'))='claimed'; assert public.app_has_claimed_name();
  perform pg_temp.as_('cy@x.invalid'); assert public.claim_roster_name(pg_temp.id('Cy Linked'))='claimed';
  -- only a guess on file: waits
  perform pg_temp.as_('di@x.invalid'); assert public.claim_roster_name(pg_temp.id('Di Open'))='pending';
  -- stranger: waits, no access, name still free
  perform pg_temp.as_('stranger@x.invalid'); assert public.claim_roster_name(pg_temp.id('Bob Nofile'))='pending'; assert not public.app_has_claimed_name();
  assert pg_temp.st('Bob Nofile')='unclaimed/-'; assert (select status from public.my_roster())='pending_review'; assert not exists (select 1 from public.my_missing_photo());
  perform pg_temp.fails('select public.submit_missing_photo(''uploads/a'')','claim your name'); perform pg_temp.fails('select public.org_pending_claims()','organizer only');
  -- the real Bob can ask too; typing the name instead of picking it is the same check
  perform pg_temp.as_('bob@x.invalid'); perform public.request_roster_name('  bob   nofile '); assert (select display_name from public.my_roster())='Bob Nofile'; assert not public.app_has_claimed_name();
  -- organizer name: waits, gives no organizer rights
  perform pg_temp.as_('evil@x.invalid'); assert public.claim_roster_name(pg_temp.id('Olga Organizer'))='pending'; perform pg_temp.fails('select public.org_pending_claims()','organizer only');
  -- yearbook name not on the list: no longer automatic
  perform pg_temp.as_('yb@x.invalid'); perform public.request_roster_name('yb only'); assert not public.app_has_claimed_name(); assert pg_temp.st('Yb Only')='pending_review/yb@x.invalid';
  perform pg_temp.as_('oldp@x.invalid'); assert not public.app_has_claimed_name();
  -- organizer decides
  perform pg_temp.as_('org@x.invalid'); assert jsonb_array_length(public.org_pending_claims())=4;
  select (x->>'id')::uuid into c from jsonb_array_elements(public.org_pending_claims()) x where x->>'email'='evil@x.invalid';
  perform pg_temp.fails(format('select public.org_review_claim(%L,true)',c),'organizer rights');
  perform pg_temp.as_('top@x.invalid'); perform public.org_review_claim(c,false);
  perform pg_temp.as_('org@x.invalid');
  select (x->>'id')::uuid into c from jsonb_array_elements(public.org_pending_claims()) x where x->>'email'='bob@x.invalid'; perform public.org_review_claim(c,true);
  assert pg_temp.st('Bob Nofile')='claimed/bob@x.invalid'; perform pg_temp.fails(format('select public.org_review_claim(%L,true)',c),'no longer waiting');
  select (x->>'id')::uuid into c from jsonb_array_elements(public.org_pending_claims()) x where x->>'email'='stranger@x.invalid'; perform pg_temp.fails(format('select public.org_review_claim(%L,true)',c),'already claimed'); perform public.org_review_claim(c,false);
  perform pg_temp.as_('bob@x.invalid'); assert public.app_has_claimed_name(); perform pg_temp.fails('select public.claim_roster_name(pg_temp.id(''Di Open''))','already claimed a name');
  -- changing your mind keeps one request
  perform pg_temp.as_('stranger@x.invalid'); perform public.claim_roster_name(pg_temp.id('Di Open')); perform public.claim_roster_name(pg_temp.id('Olga Organizer'));
  perform pg_temp.as_('top@x.invalid'); assert (select count(*) from jsonb_array_elements(public.org_pending_claims()) x where x->>'email'='stranger@x.invalid')=1;
  perform pg_temp.fails('select 1 from private.name_claims','permission denied');
end $$;
reset role; set role anon; do $$ begin perform public.claim_roster_name(gen_random_uuid()); raise exception 'LEAK'; exception when insufficient_privilege then null; end $$; reset role;
do $$ begin assert (select person_id is not null from public.roster where display_name='Bob Nofile'); assert (select count(*) from private.organizer_log where new='waiting')=7; end $$;
\echo name-claims db: all checks passed
