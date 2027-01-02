-- Owner, 2027-01-01: the temporary phone-number code runs through Jan 26, 2027 (Eastern) instead of 14 days.
-- The 14-day cap becomes a fixed cap at that moment. The July status date (status_until) is not touched.
do $$
declare c text; n integer;
begin
  select conname into strict c from pg_constraint
   where conrelid = 'private.phone_codes'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%expires_at%14 days%';
  execute format('alter table private.phone_codes drop constraint %I', c);
  alter table private.phone_codes add constraint phone_codes_expires_cap check (expires_at <= timestamptz '2027-01-27 00:00:00-05');
  update private.phone_codes set expires_at = timestamptz '2027-01-27 00:00:00-05' where off_at is null and expires_at > now();
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 code, found %', n; end if;
end $$;
