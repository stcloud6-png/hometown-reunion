-- Demo codes: checks for a THROWAWAY LOCAL database only (stand-in tables; never run on live).
\set ON_ERROR_STOP on
create role anon; create role authenticated; create schema private;
create table public.roster (id uuid primary key default gen_random_uuid(), display_name text);
create table private.logged (action text, name text, new text);
create function private.org_require_top() returns uuid language plpgsql stable as $$ begin
  if current_setting('t.top', true) = 'y' then return (select id from public.roster limit 1); end if; raise exception 'top level only'; end $$;
create function private.org_log(a uuid, b text, c uuid, d text, e text, f text, g text, h jsonb default null) returns bigint language sql as $$ insert into private.logged values (b, d, g) returning 1::bigint $$;
insert into public.roster (display_name) values ('Test Organizer');
\ir ../supabase/migrations/20261221_demo_codes.sql
do $$ declare c text; t1 text; t2 text; i uuid; n int; begin
  begin perform public.org_demo_codes(); raise exception 'FAIL list open'; exception when others then assert sqlerrm = 'top level only', sqlerrm; end;
  begin perform public.org_demo_code_create('x', 7); raise exception 'FAIL create open'; exception when others then assert sqlerrm = 'top level only', sqlerrm; end;
  perform set_config('t.top', 'y', false);
  c := public.org_demo_code_create(' Guest ', 7); assert c ~ '^[A-HJ-NP-Z2-9]{10}$', c;
  assert (select expires_at - created_at = interval '7 days' and label = 'Guest' from private.demo_codes), 'expiry';
  begin perform public.org_demo_code_create('x', 31); raise exception 'FAIL days'; exception when others then assert sqlerrm like 'Choose%', sqlerrm; end;
  assert public.demo_enter('nope') is null and public.demo_enter(null) is null, 'bad code';
  t1 := public.demo_enter(lower(left(c, 5) || '-' || right(c, 5))); assert t1 is not null, 'enter';
  assert public.demo_check(t1, 'planner') and public.demo_check(t1, 'planner') and public.demo_check(t1, 'BAD <x>'), 'check';
  assert (select screens = array['planner'] from private.demo_visits), 'screens';
  assert not public.demo_check('zzz', 'planner') and not public.demo_check(null, null), 'bad token';
  t2 := public.demo_enter(c); assert not public.demo_check(t1, 'media') and public.demo_check(t2, 'media'), 'newest visit wins';
  select id into i from private.demo_codes; perform public.org_demo_code_off(i); perform public.org_demo_code_off(i);
  assert not public.demo_check(t2, 'media') and public.demo_enter(c) is null, 'off at once';
  assert jsonb_array_length(public.org_demo_codes() -> 0 -> 'visits') = 2, 'log';
  c := public.org_demo_code_create('Two', 1); t1 := public.demo_enter(c);
  update private.demo_codes set expires_at = now() where code = c;
  assert not public.demo_check(t1, 'media') and public.demo_enter(c) is null, 'expired';
  select count(*) into n from private.logged; assert n = 3, 'history ' || n;
  for n in 1..500 loop assert private.demo_new_code() ~ '^[A-HJ-NP-Z2-9]{10}$'; end loop;
  assert not has_table_privilege('anon', 'private.demo_codes', 'select') and not has_table_privilege('authenticated', 'private.demo_visits', 'select'), 'tables closed';
  assert has_function_privilege('anon', 'public.demo_enter(text)', 'execute') and not has_function_privilege('anon', 'public.org_demo_codes()', 'execute')
     and not has_function_privilege('anon', 'public.org_demo_code_off(uuid)', 'execute') and not has_function_privilege('authenticated', 'private.demo_new_code()', 'execute'), 'grants';
end $$;
\echo demo codes: all checks passed
