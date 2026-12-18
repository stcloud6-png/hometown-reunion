-- 2026-12-18: past-reunion photos shown over the 1987 portraits in the yearbook (30th reunion, 2017, first).
-- Additive: one new table, one new public storage bucket, one read function. No existing object changes.
-- Rollback: drop function public.yearbook_reunion_photos(text); drop table public.yearbook_reunion_photos;
--           empty and delete the 'reunion-photos' bucket.

create table public.yearbook_reunion_photos (
  id          bigint generated always as identity primary key,
  yearbook_id bigint not null references public.yearbook_names(id) on delete cascade,
  reunion     text   not null check (reunion ~ '^r[0-9]{4}$'),            -- 'r2017' = 30th
  path        text   not null unique check (path ~ '^[0-9]{4}/[0-9]+-[0-9a-f]{16}\.jpg$'),
  box         jsonb  not null check (jsonb_typeof(box) = 'array' and jsonb_array_length(box) = 4), -- % of the page: left, top, width, height
  hidden      boolean not null default false,                             -- take a photo down without deleting it
  created_at  timestamptz not null default now(),
  unique (yearbook_id, reunion)
);
alter table public.yearbook_reunion_photos enable row level security;
revoke all on public.yearbook_reunion_photos from public, anon, authenticated;

-- Viewable by everyone (owner, 2026-12-18); nobody can list, upload, change or delete through the site.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reunion-photos', 'reunion-photos', true, 1048576, array['image/jpeg']);

create function public.yearbook_reunion_photos(p_reunion text)
returns table (page integer, yb_box jsonb, box jsonb, path text)
language sql stable security definer set search_path to ''
as $$
  select y.page, y.box, p.box, p.path
    from public.yearbook_reunion_photos p
    join public.yearbook_names y on y.id = p.yearbook_id
   where p.reunion = p_reunion and not p.hidden and y.page is not null and y.box is not null
   order by y.page, p.yearbook_id
$$;
revoke all on function public.yearbook_reunion_photos(text) from public;
grant execute on function public.yearbook_reunion_photos(text) to anon, authenticated;
