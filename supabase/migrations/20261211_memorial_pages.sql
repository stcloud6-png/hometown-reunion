-- Memorial pages (2026-12-11, owner approved): tap a classmate on the In Memory page → their own page.
--  * Bio / obituary / life story: any organizer writes or edits it (Derek, Media, leads; others encouraged).
--  * Photo gallery: organizers add photos. Ralph, John, Frank (top level) or the Media organizer go live at once;
--    other organizers' photos wait for one of them (same rule as the In Memory portrait).
--  * "Say a few words": any signed-in classmate posts a tribute; it shows only after any organizer approves it.
--  * Everything on the page is public once approved (owner, 2026-12-11). Pending items: organizers + the author only.
-- Backups before applying: private.bk_20261211g_functions (missing_photo_approved, org_memorial_me).

-- ---------------------------------------------------------------- tables
alter table private.memorials add column if not exists bio text check (char_length(bio) <= 20000);
alter table private.memorials add column if not exists bio_link text check (bio_link ~ '^https://\S+$' and char_length(bio_link) <= 500);
alter table private.memorials add column if not exists bio_by uuid;
alter table private.memorials add column if not exists bio_at timestamptz;

create table if not exists private.memorial_photos (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  path text not null unique check (path ~ '^uploads/memorial/[A-Za-z0-9._-]+$'),
  caption text check (char_length(caption) <= 300),
  status text not null check (status in ('pending', 'approved')),
  added_by uuid not null,
  reviewed_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists memorial_photos_key on private.memorial_photos (key);
alter table private.memorial_photos enable row level security;
revoke all on private.memorial_photos from public, anon, authenticated;

create table if not exists private.memorial_tributes (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  author_roster_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 1500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz
);
create index if not exists memorial_tributes_key on private.memorial_tributes (key, status);
alter table private.memorial_tributes enable row level security;
revoke all on private.memorial_tributes from public, anon, authenticated;

-- The signed-in classmate's own roster entry (claimed name), or null.
create or replace function private.memorial_author() returns uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.roster r
   where public.app_current_email() is not null and lower(r.claimed_email) = public.app_current_email() and r.status = 'claimed'
   limit 1
$$;
revoke all on function private.memorial_author() from public, anon, authenticated;

-- ---------------------------------------------------------------- read: one classmate's page (public)
create or replace function public.memorial_page(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with p as (select * from private.memorial_people() where key = p_key limit 1),
       ctx as (select private.org_me() as org, private.memorial_author() as me)
  select case when not exists (select 1 from p) then null else jsonb_build_object(
    'key', p.key, 'name', p.name, 'yearbook_name', p.yearbook_name, 'page', p.page, 'box', p.box,
    'died_year', m.died_year, 'died_on', m.died_on,
    'photo_path', case when m.photo_status = 'approved' or (m.photo_status = 'pending' and ctx.org is not null) then m.photo_path end,
    'missing_photo_path', (select mp.storage_path from public.missing_photos mp where mp.roster_id = p.roster_id and mp.status = 'approved' order by mp.reviewed_at desc nulls last limit 1),
    'bio', m.bio, 'bio_link', m.bio_link, 'bio_at', m.bio_at,
    'bio_by', (select r.display_name from public.roster r where r.id = m.bio_by),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'caption', ph.caption, 'pending', ph.status = 'pending') order by ph.created_at)
                          from private.memorial_photos ph where ph.key = p.key and (ph.status = 'approved' or ctx.org is not null)), '[]'::jsonb),
    'tributes', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'author', a.display_name, 'body', t.body, 'created_at', t.created_at,
                                   'status', t.status, 'mine', t.author_roster_id = ctx.me) order by t.created_at)
                            from private.memorial_tributes t join public.roster a on a.id = t.author_roster_id
                           where t.key = p.key and (t.status = 'approved' or (ctx.org is not null and t.status = 'pending') or t.author_roster_id = ctx.me)), '[]'::jsonb),
    'can_write', ctx.me is not null
  ) end
    from p cross join ctx left join private.memorials m on m.key = p.key
$$;
grant execute on function public.memorial_page(text) to anon, authenticated;

-- ---------------------------------------------------------------- classmates: say a few words
create or replace function public.memorial_tribute_save(p_key text, p_body text, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.memorial_author(); nm text; v uuid; b text := btrim(p_body);
begin
  if me is null then raise exception 'Please sign in to post.'; end if;
  select name into nm from private.memorial_people() where key = p_key;
  if nm is null then raise exception 'Not on the In Memory page.'; end if;
  if char_length(b) < 1 or char_length(b) > 1500 then raise exception 'Please write between 1 and 1,500 characters.'; end if;
  if p_id is not null then
    -- Editing your own post sends it back for approval.
    update private.memorial_tributes set body = b, status = 'pending', updated_at = now(), reviewed_by = null, reviewed_at = null
     where id = p_id and key = p_key and author_roster_id = me returning id into v;
    if v is null then raise exception 'Post not found.'; end if;
  else
    if (select count(*) from private.memorial_tributes where author_roster_id = me and status = 'pending') >= 10 then
      raise exception 'You have several posts waiting for approval already. Please try again once they are reviewed.';
    end if;
    insert into private.memorial_tributes (key, author_roster_id, body) values (p_key, me, b) returning id into v;
  end if;
  return v;
end $$;

create or replace function public.memorial_tribute_withdraw(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.memorial_author();
begin
  if me is null then raise exception 'Please sign in.'; end if;
  delete from private.memorial_tributes where id = p_id and author_roster_id = me;
end $$;

-- ---------------------------------------------------------------- organizers
create or replace function public.org_memorial_bio_set(p_key text, p_bio text, p_link text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); nm text; old private.memorials; b text := nullif(btrim(p_bio), ''); l text := nullif(btrim(p_link), '');
begin
  select name into nm from private.memorial_people() where key = p_key;
  if nm is null then raise exception 'Not on the In Memory page.'; end if;
  if char_length(b) > 20000 then raise exception 'That is longer than 20,000 characters.'; end if;
  if l is not null and (l !~ '^https://\S{4,}$' or char_length(l) > 500) then raise exception 'The link should start with https://'; end if;
  select * into old from private.memorials where key = p_key;
  insert into private.memorials (key, bio, bio_link, bio_by, bio_at, updated_by, updated_at)
  values (p_key, b, l, me, now(), me, now())
  on conflict (key) do update set bio = excluded.bio, bio_link = excluded.bio_link, bio_by = me, bio_at = now(), updated_by = me, updated_at = now();
  if old.bio is distinct from b or old.bio_link is distinct from l then
    perform private.org_log(me, 'memorial', null, nm, null, null,
      case when b is null and old.bio is not null then 'life story removed' when old.bio is null then 'life story added' else 'life story edited' end,
      jsonb_build_object('key', p_key));
  end if;
end $$;

create or replace function public.org_memorial_photo_add(p_key text, p_path text, p_caption text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); nm text; v uuid; ok boolean := private.memorial_can_approve();
begin
  select name into nm from private.memorial_people() where key = p_key;
  if nm is null then raise exception 'Not on the In Memory page.'; end if;
  if p_path !~ '^uploads/memorial/[A-Za-z0-9._-]+$' then raise exception 'Bad photo path.'; end if;
  if (select count(*) from private.memorial_photos where key = p_key) >= 60 then raise exception 'This page already has 60 photos.'; end if;
  insert into private.memorial_photos (key, path, caption, status, added_by, reviewed_by)
  values (p_key, p_path, nullif(btrim(left(p_caption, 300)), ''), case when ok then 'approved' else 'pending' end, me, case when ok then me end)
  returning id into v;
  perform private.org_log(me, 'memorial', null, nm, null, null, case when ok then 'gallery photo added' else 'gallery photo waiting for approval' end, jsonb_build_object('key', p_key));
  return v;
end $$;

-- Approve / turn down a waiting gallery photo, or remove one (top level / Media; anyone may remove their own waiting photo).
create or replace function public.org_memorial_photo_review(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); ph private.memorial_photos; nm text;
begin
  select * into ph from private.memorial_photos where id = p_id;
  if ph.id is null then raise exception 'Photo not found.'; end if;
  if not private.memorial_can_approve() and not (ph.added_by = me and ph.status = 'pending' and not p_approve) then
    raise exception 'Only Ralph, John, Frank or the Media organizer can approve or remove gallery photos.';
  end if;
  select name into nm from private.memorial_people() where key = ph.key;
  if p_approve then
    update private.memorial_photos set status = 'approved', reviewed_by = me where id = p_id and status = 'pending';
    if found then perform private.org_log(me, 'memorial', null, nm, null, 'gallery photo waiting', 'gallery photo approved', jsonb_build_object('key', ph.key)); end if;
  else
    delete from private.memorial_photos where id = p_id;
    perform private.org_log(me, 'memorial', null, nm, null, null, case when ph.status = 'pending' then 'gallery photo turned down' else 'gallery photo removed' end, jsonb_build_object('key', ph.key));
  end if;
end $$;

create or replace function public.org_memorial_photo_caption(p_id uuid, p_caption text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any');
begin
  update private.memorial_photos set caption = nullif(btrim(left(p_caption, 300)), '') where id = p_id;
end $$;

-- Any organizer approves or declines classmates' posts; approved posts can be taken down again.
create or replace function public.org_memorial_tribute_review(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); t private.memorial_tributes; nm text;
begin
  if p_status not in ('approved', 'declined') then raise exception 'Bad status.'; end if;
  select * into t from private.memorial_tributes where id = p_id;
  if t.id is null then raise exception 'Post not found.'; end if;
  update private.memorial_tributes set status = p_status, reviewed_by = me, reviewed_at = now() where id = p_id;
  select name into nm from private.memorial_people() where key = t.key;
  perform private.org_log(me, 'memorial', t.author_roster_id, nm, null, t.status,
    case p_status when 'approved' then 'tribute approved' else 'tribute declined' end, jsonb_build_object('key', t.key));
end $$;

-- What's waiting across all memorial pages (organizers), for the In Memory page and its badge.
create or replace function public.org_memorial_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.org_require('any');
begin
  return jsonb_build_object(
    'tributes', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'key', t.key, 'name', p.name, 'author', a.display_name, 'body', t.body, 'created_at', t.created_at) order by t.created_at)
                            from private.memorial_tributes t join private.memorial_people() p on p.key = t.key join public.roster a on a.id = t.author_roster_id
                           where t.status = 'pending'), '[]'::jsonb),
    'photos', (select count(*) from private.memorial_photos where status = 'pending'));
end $$;

-- Buttons on the page, plus counts of what is waiting and which pages have a life story / gallery.
create or replace function public.org_memorial_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('can_edit', private.org_me() is not null, 'can_approve', private.memorial_can_approve(),
    'pending_tributes', case when private.org_me() is not null then (select count(*) from private.memorial_tributes where status = 'pending') else 0 end,
    'pending_photos', case when private.org_me() is not null then (select count(*) from private.memorial_photos where status = 'pending') else 0 end)
$$;

-- Which cards have something to read (public): life story, photos, approved posts.
create or replace function public.memorial_page_counts() returns table(key text, has_bio boolean, photos integer, tributes integer)
language sql stable security definer set search_path = '' as $$
  select p.key, coalesce(m.bio is not null, false),
         (select count(*)::int from private.memorial_photos ph where ph.key = p.key and ph.status = 'approved'),
         (select count(*)::int from private.memorial_tributes t where t.key = p.key and t.status = 'approved')
    from private.memorial_people() p left join private.memorials m on m.key = p.key
$$;
grant execute on function public.memorial_page_counts() to anon, authenticated;

revoke all on function public.memorial_tribute_save(text, text, uuid), public.memorial_tribute_withdraw(uuid),
  public.org_memorial_bio_set(text, text, text), public.org_memorial_photo_add(text, text, text), public.org_memorial_photo_review(uuid, boolean),
  public.org_memorial_photo_caption(uuid, text), public.org_memorial_tribute_review(uuid, text), public.org_memorial_queue(), public.org_memorial_me() from public, anon;
grant execute on function public.memorial_tribute_save(text, text, uuid), public.memorial_tribute_withdraw(uuid),
  public.org_memorial_bio_set(text, text, text), public.org_memorial_photo_add(text, text, text), public.org_memorial_photo_review(uuid, boolean),
  public.org_memorial_photo_caption(uuid, text), public.org_memorial_tribute_review(uuid, text), public.org_memorial_queue(), public.org_memorial_me() to authenticated;

-- Gallery photos are readable once approved; organizers also see waiting ones.
create or replace function public.missing_photo_approved(p_path text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from missing_photos m where m.storage_path = p_path and m.status = 'approved')
      or exists (select 1 from private.memorials x where x.photo_path = p_path and (x.photo_status = 'approved' or private.org_me() is not null))
      or exists (select 1 from private.memorial_photos g where g.path = p_path and (g.status = 'approved' or private.org_me() is not null))
$function$;
