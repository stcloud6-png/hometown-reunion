-- Public memorial pages (bhs87.com/in-memory/<slug>), owner-approved 2026-12-15.
--  * private.short_name: author names shown to visitors (now initials "D.M.": see 20261215_memorial_author_initials.sql;
--    full names only for signed-in classmates and organizers).
--  * private.memorial_slugs: one stable web address per memorial ("alex-hand").
--  * public.memorial_public_pages: everything the public pages may show. Approved items only, no life
--    stories, short author names. Used by the Vercel page/image/sitemap functions with the public key.
--  * public.memorial_page: life story fields now go to organizers only (drafts stay private until the
--    owner publishes them; then this condition is the one to change), short author names for visitors,
--    and the page's slug.
--  * public.memorial_page_counts: "has a life story" only for organizers.
-- Backup before applying: private.bk_20261215_functions (memorial_page, memorial_page_counts).

create or replace function private.short_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare n text := btrim(regexp_replace(coalesce(p_name, ''), '\s*\([^)]*\)', '', 'g')); parts text[]; last text;
begin
  if n = '' then return btrim(coalesce(p_name, '')); end if;
  parts := regexp_split_to_array(n, '\s+');
  if array_length(parts, 1) = 1 then return parts[1]; end if;
  last := parts[array_length(parts, 1)];
  if last ~* '^(jr|sr|ii|iii|iv)\.?,?$' and array_length(parts, 1) > 2 then last := parts[array_length(parts, 1) - 1]; end if;
  return parts[1] || ' ' || upper(left(last, 1)) || '.';
end $$;
revoke all on function private.short_name(text) from public, anon, authenticated;

create or replace function private.memorial_slugs() returns table(key text, slug text)
language sql stable security definer set search_path = '' as $$
  with p as (
    select x.key, nullif(lower(regexp_replace(regexp_replace(
             translate(x.name, 'áéíóúñüÁÉÍÓÚÑÜ', 'aeiounuAEIOUNU'), '[^A-Za-z0-9]+', '-', 'g'), '(^-+|-+$)', '', 'g')), '') as s
      from private.memorial_people() x
  ), n as (
    select p.key, coalesce(p.s, 'classmate') as s, row_number() over (partition by coalesce(p.s, 'classmate') order by p.key) as i from p
  )
  select n.key, case when n.i = 1 then n.s else n.s || '-' || n.i end from n
$$;
revoke all on function private.memorial_slugs() from public, anon, authenticated;

create or replace function public.memorial_public_pages() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', s.slug, 'key', p.key, 'name', p.name, 'page', p.page, 'box', p.box,
    'died_year', m.died_year, 'died_on', m.died_on,
    'photo_path', case when m.photo_status = 'approved' then m.photo_path end,
    'missing_photo_path', (select mp.storage_path from public.missing_photos mp where mp.roster_id = p.roster_id and mp.status = 'approved' order by mp.reviewed_at desc nulls last limit 1),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'caption', ph.caption) order by ph.created_at)
                          from private.memorial_photos ph where ph.key = p.key and ph.status = 'approved'), '[]'::jsonb),
    'tributes', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'author', private.short_name(a.display_name), 'body', t.body,
                                   'created_at', t.created_at) order by t.created_at)
                            from private.memorial_tributes t join public.roster a on a.id = t.author_roster_id
                           where t.key = p.key and t.status = 'approved'), '[]'::jsonb),
    'updated_at', greatest(m.updated_at, m.bio_at,
                    (select max(t.updated_at) from private.memorial_tributes t where t.key = p.key and t.status = 'approved'),
                    (select max(ph.created_at) from private.memorial_photos ph where ph.key = p.key and ph.status = 'approved'))
  ) order by p.name), '[]'::jsonb)
    from private.memorial_people() p
    join private.memorial_slugs() s on s.key = p.key
    left join private.memorials m on m.key = p.key
$$;
grant execute on function public.memorial_public_pages() to anon, authenticated;

create or replace function public.memorial_page(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with p as (select * from private.memorial_people() where key = p_key limit 1),
       ctx as (select private.org_me() as org, private.memorial_author() as me)
  select case when not exists (select 1 from p) then null else jsonb_build_object(
    'key', p.key, 'name', p.name, 'yearbook_name', p.yearbook_name, 'page', p.page, 'box', p.box,
    'slug', (select s.slug from private.memorial_slugs() s where s.key = p.key),
    'died_year', m.died_year, 'died_on', m.died_on,
    'photo_path', case when m.photo_status = 'approved' or (m.photo_status = 'pending' and ctx.org is not null) then m.photo_path end,
    'missing_photo_path', (select mp.storage_path from public.missing_photos mp where mp.roster_id = p.roster_id and mp.status = 'approved' order by mp.reviewed_at desc nulls last limit 1),
    -- Life stories: organizers only until the owner publishes them.
    'bio', case when ctx.org is not null then m.bio end,
    'bio_link', case when ctx.org is not null then m.bio_link end,
    'bio_at', case when ctx.org is not null then m.bio_at end,
    'bio_by', case when ctx.org is not null then (select r.display_name from public.roster r where r.id = m.bio_by) end,
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'caption', ph.caption, 'pending', ph.status = 'pending') order by ph.created_at)
                          from private.memorial_photos ph where ph.key = p.key and (ph.status = 'approved' or ctx.org is not null)), '[]'::jsonb),
    'tributes', coalesce((select jsonb_agg(jsonb_build_object('id', t.id,
                                   'author', case when ctx.me is not null or ctx.org is not null then a.display_name else private.short_name(a.display_name) end,
                                   'body', t.body, 'created_at', t.created_at,
                                   'status', t.status, 'mine', t.author_roster_id = ctx.me) order by t.created_at)
                            from private.memorial_tributes t join public.roster a on a.id = t.author_roster_id
                           where t.key = p.key and (t.status = 'approved' or (ctx.org is not null and t.status = 'pending') or t.author_roster_id = ctx.me)), '[]'::jsonb),
    'can_write', ctx.me is not null
  ) end
    from p cross join ctx left join private.memorials m on m.key = p.key
$$;
grant execute on function public.memorial_page(text) to anon, authenticated;

create or replace function public.memorial_page_counts() returns table(key text, has_bio boolean, photos integer, tributes integer)
language sql stable security definer set search_path = '' as $$
  select p.key, coalesce(m.bio is not null, false) and private.org_me() is not null,
         (select count(*)::int from private.memorial_photos ph where ph.key = p.key and ph.status = 'approved'),
         (select count(*)::int from private.memorial_tributes t where t.key = p.key and t.status = 'approved')
    from private.memorial_people() p left join private.memorials m on m.key = p.key
$$;
grant execute on function public.memorial_page_counts() to anon, authenticated;
