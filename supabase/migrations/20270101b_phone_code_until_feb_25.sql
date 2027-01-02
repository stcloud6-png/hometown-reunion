-- Owner, 2027-01-01: the temporary phone-number code runs through Feb 25, 2027 (Eastern). July status date not touched.
do $$
declare n integer;
begin
  alter table private.phone_codes drop constraint phone_codes_expires_cap;
  alter table private.phone_codes add constraint phone_codes_expires_cap check (expires_at <= timestamptz '2027-02-26 00:00:00-05');
  update private.phone_codes set expires_at = timestamptz '2027-02-26 00:00:00-05' where off_at is null and expires_at > now();
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected 1 code, found %', n; end if;
end $$;
