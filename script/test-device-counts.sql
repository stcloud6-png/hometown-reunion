-- Throwaway LOCAL database only, after script/test-cluster-phones.sql (uses its made-up people).
reset role;
create or replace function public.app_is_test_account() returns boolean language sql stable as $$ select public.app_current_email() = 't@x.invalid' $$;
\i supabase/migrations/20261224_device_counts.sql
insert into private.device_counts values (current_date - 60, 'phone', true, 5);
set role authenticated;
do $$ declare j jsonb; e text;
begin
  foreach e in array array['np@x.invalid','p@x.invalid','new@x.invalid','t@x.invalid'] loop
    perform set_config('t.email', e, false); perform public.device_count('phone', true);
  end loop;
  perform public.device_count('computer', false);
  perform set_config('t.email', 'np@x.invalid', false); perform public.device_count('computer', false);
  begin perform public.device_count('fridge', true); raise exception 'BAD DEVICE'; exception when check_violation then null; end;
  begin perform public.device_count('phone', null); raise exception 'NULL OWN'; exception when not_null_violation then null; end;
  foreach e in array array['org@x.invalid','admin@x.invalid'] loop
    perform set_config('t.email', e, false); j := public.org_device_stats();
    assert j = '[{"device":"computer","own":false,"total":1,"last30":1},{"device":"phone","own":true,"total":8,"last30":3}]'::jsonb, j::text;
  end loop;
  foreach e in array array['np@x.invalid','t@x.invalid',''] loop
    perform set_config('t.email', e, false);
    begin perform public.org_device_stats(); raise exception 'LEAK %', e; exception when insufficient_privilege then null; end;
  end loop;
  begin perform public.device_count('phone', true); raise exception 'NOT SIGNED IN'; exception when insufficient_privilege then null; end;
  begin perform 1 from private.device_counts; raise exception 'LEAK table'; exception when insufficient_privilege then null; end;
end $$;
reset role; set role anon;
do $$ begin perform public.device_count('phone', true); raise exception 'LEAK anon'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.org_device_stats(); raise exception 'LEAK anon'; exception when insufficient_privilege then null; end $$;
\echo device-counts db: all checks passed
