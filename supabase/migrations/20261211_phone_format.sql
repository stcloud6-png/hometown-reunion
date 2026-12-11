-- Class Directory phone format (owner, 2026-12-11). WhatsApp needs the country code, and "507" is both Panama's
-- country code and a southern-Minnesota area code, so numbers are stored in one clear format:
--   US / Canada (+1):  +1 (507) 555-1234     (10 digits without +, or 11 digits starting with 1)
--   Panama (+507):     +507 6123-4567 (mobile, 8 digits) or +507 212-3456 (landline, 7 digits; only when typed with +507)
--                      8 digits starting with 6 typed without a code are taken as a Panama mobile
--   Anywhere else:     must start with + and the country code; kept as typed (digits, spaces, dashes, brackets)
-- A trigger formats every save (classmates and organizers alike); anything that can't be read is refused with a
-- message saying what's needed. Existing numbers are reformatted once (data step below; backup first).

create or replace function private.phone_normalize(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare t text := btrim(coalesce(p, '')); d text; plus boolean;
begin
  if t = '' then return null; end if;
  d := regexp_replace(t, '\D', '', 'g');
  plus := left(t, 1) = '+' or left(t, 2) = '00';
  if left(t, 2) = '00' then d := substr(d, 3); end if;
  if length(d) = 11 and left(d, 1) = '1' then
    return format('+1 (%s) %s-%s', substr(d, 2, 3), substr(d, 5, 3), substr(d, 8, 4));
  elsif length(d) = 10 and not plus then
    return format('+1 (%s) %s-%s', substr(d, 1, 3), substr(d, 4, 3), substr(d, 7, 4));
  elsif length(d) = 11 and left(d, 3) = '507' then
    return format('+507 %s-%s', substr(d, 4, 4), substr(d, 8, 4));
  elsif length(d) = 10 and plus and left(d, 3) = '507' then
    return format('+507 %s-%s', substr(d, 4, 3), substr(d, 7, 4));
  elsif length(d) = 8 and not plus and left(d, 1) = '6' then
    return format('+507 %s-%s', substr(d, 1, 4), substr(d, 5, 4));
  elsif plus and (left(d, 1) = '1' or left(d, 3) = '507') then
    null; -- +1 / +507 with the wrong number of digits: refused below
  elsif plus and length(d) between 7 and 15 then
    return '+' || btrim(regexp_replace(regexp_replace(substr(t, case when left(t, 2) = '00' then 3 else 2 end), '[^0-9 ()-]', '', 'g'), '\s+', ' ', 'g'));
  end if;
  raise exception 'Please check the phone number. US: +1 (555) 123-4567 · Panama: +507 6123-4567 · other countries: + and the country code.';
end $$;
revoke all on function private.phone_normalize(text) from public, anon, authenticated;

create or replace function private.directory_phone_format() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.phone is distinct from old.phone then
    new.phone := private.phone_normalize(new.phone);
  end if;
  return new;
end $$;
revoke all on function private.directory_phone_format() from public, anon, authenticated;

drop trigger if exists directory_phone_format on public.directory;
create trigger directory_phone_format before insert or update of phone on public.directory
  for each row execute function private.directory_phone_format();

-- Data step (run once, after a backup to private.bk_20261211h_directory_phone):
--   update public.directory set phone = private.phone_normalize(phone)
--    where coalesce(btrim(phone), '') <> '' and phone is distinct from private.phone_normalize(phone);
