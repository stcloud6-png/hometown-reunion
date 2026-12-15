-- Owner, 2026-12-15: on public memorial pages visitors see the authors of classmates' words as initials only
-- ("D.M."); full names only once signed in (classmates and organizers). Changes private.short_name, used by
-- public.memorial_public_pages and public.memorial_page. Backup: private.bk_20261215d_functions.
create or replace function private.short_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare n text := btrim(regexp_replace(coalesce(p_name, ''), '\s*\([^)]*\)', '', 'g')); parts text[]; last text;
begin
  if n = '' then n := btrim(coalesce(p_name, '')); end if;
  if n = '' then return ''; end if;
  parts := regexp_split_to_array(n, '\s+');
  if array_length(parts, 1) = 1 then return upper(left(parts[1], 1)) || '.'; end if;
  last := parts[array_length(parts, 1)];
  if last ~* '^(jr|sr|ii|iii|iv)\.?,?$' and array_length(parts, 1) > 2 then last := parts[array_length(parts, 1) - 1]; end if;
  return upper(left(parts[1], 1)) || '.' || upper(left(last, 1)) || '.';
end $$;
revoke all on function private.short_name(text) from public, anon, authenticated;
