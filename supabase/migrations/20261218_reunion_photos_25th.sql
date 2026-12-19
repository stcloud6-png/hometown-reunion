-- 2026-12-18: 25th Reunion (2012) in the yearbook's past reunions, and the Reunion pages.
-- Additive: yearbook_reunion_photos can now also hold
--   * someone at a reunion who has no newer photo (path null: their 1987 portrait is used), and
--   * someone with no senior portrait (yearbook_id null, display_name set: shown on Missing Photos).
-- Existing rows and the function yearbook_reunion_photos(text) are unchanged.
-- Rollback: delete the 'r2012' rows and 2012/ files; drop function public.reunion_people(text);
--           drop the two checks, the index and the two columns; set the three columns back to not null.
alter table public.yearbook_reunion_photos
  alter column yearbook_id drop not null,
  alter column path drop not null,
  alter column box drop not null,
  add column display_name text,
  add column sort_order numeric,          -- place among the yearbook ids (alphabetical) for names with no portrait
  add constraint yrp_who check ((yearbook_id is null) <> (display_name is null)),
  add constraint yrp_box check (path is null or yearbook_id is null or box is not null);
create unique index yrp_reunion_name on public.yearbook_reunion_photos (reunion, display_name) where display_name is not null;

create function public.reunion_people(p_reunion text)
returns table (name text, page integer, yb_box jsonb, box jsonb, path text, rip boolean)
language sql stable security definer set search_path to ''
as $$
  select coalesce(y.name, p.display_name), y.page, y.box, p.box, p.path, coalesce('RIP' = any(y.categories), false)
    from public.yearbook_reunion_photos p
    left join public.yearbook_names y on y.id = p.yearbook_id
   where p.reunion = p_reunion and not p.hidden
     and (p.yearbook_id is null or (y.page is not null and y.box is not null))
   order by coalesce(p.sort_order, y.id)
$$;
revoke all on function public.reunion_people(text) from public;
grant execute on function public.reunion_people(text) to anon, authenticated;
