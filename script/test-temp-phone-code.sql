-- Throwaway LOCAL database only, after script/test-cluster-phones.sql (uses its made-up people).
reset role; create schema if not exists extensions; create extension if not exists pgcrypto schema extensions;
\i supabase/migrations/20261222_temp_phone_code.sql
insert into private.phone_codes (code_sha256, created_at, expires_at, off_at) values
 (encode(extensions.digest('GOODGOODGOOD','sha256'),'hex'), now(), now() + interval '14 days', null),
 (encode(extensions.digest('OLDOLDOLDOLD','sha256'),'hex'), now() - interval '14 days', now() - interval '1 second', null),
 (encode(extensions.digest('OFFOFFOFFOFF','sha256'),'hex'), now(), now() + interval '1 day', now());
do $$ begin insert into private.phone_codes (code_sha256, expires_at) values (repeat('a',64), now() + interval '15 days'); raise exception 'TOO LONG ALLOWED'; exception when check_violation then null; end $$;
set role anon;
do $$ declare j jsonb; c text;
begin
  j := public.cluster_phones_by_code(' good-good good ');
  assert jsonb_array_length(j->'phones') = 1, 'one shared number; the hidden one stays out';
  foreach c in array array['OLDOLDOLDOLD','OFFOFFOFFOFF','WRONG','',null] loop
    begin perform public.cluster_phones_by_code(c); raise exception 'LEAK %', c; exception when invalid_authorization_specification then null; end;
  end loop;
  begin perform 1 from private.phone_codes; raise exception 'LEAK table'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin assert (select uses from private.phone_codes where uses > 0) = 1; end $$;
\echo temp-phone-code db: all checks passed
