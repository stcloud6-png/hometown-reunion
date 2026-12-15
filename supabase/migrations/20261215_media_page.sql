-- Media page (owner-approved 2026-12-15): fun photos and videos of the past, for classmates only.
--  * Who sees it: signed-in classmates with a claimed name, and organizers. Not public, not indexed.
--  * Photos are stored in the existing private bucket under uploads/media/; videos are links only
--    (YouTube, Vimeo, Facebook), never uploaded files.
--  * Derek (Media), Ralph, John and Frank (private.memorial_can_approve) post directly and approve;
--    everyone else's items wait for one of them. Classmates see their own waiting items and can take them back.
--  * Limits: 20 waiting items per person; caption 300, era 40, "who's in it" 200 characters; album title 80.
-- Backup before applying: private.bk_20261215c_functions (missing_photo_approved).

create table if not exists private.media_albums (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text check (char_length(description) <= 300),
  sort integer not null default 0,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
alter table private.media_albums enable row level security;
revoke all on private.media_albums from public, anon, authenticated;

create table if not exists private.media_items (
  id uuid primary key default gen_random_uuid(),
  album_id uuid references private.media_albums(id) on delete set null,
  kind text not null check (kind in ('photo', 'video')),
  path text unique check (path ~ '^uploads/media/[A-Za-z0-9._-]+$'),
  video_url text check (video_url ~ '^https://\S+$' and char_length(video_url) <= 500),
  caption text check (char_length(caption) <= 300),
  era text check (char_length(era) <= 40),
  people text check (char_length(people) <= 200),
  status text not null check (status in ('pending', 'approved')),
  added_by uuid not null,
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  check ((kind = 'photo' and path is not null and video_url is null) or (kind = 'video' and video_url is not null and path is null))
);
create index if not exists media_items_album on private.media_items (album_id);
alter table private.media_items enable row level security;
revoke all on private.media_items from public, anon, authenticated;

-- Signed-in classmate (claimed name) or organizer: their roster id; otherwise null.
create or replace function private.media_viewer() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(private.memorial_author(), private.org_me())
$$;
revoke all on function private.media_viewer() from public, anon, authenticated;

create or replace function private.media_video_ok(p_url text) returns boolean
language sql immutable set search_path = '' as $$
  select p_url ~* '^https://((www|m)\.)?(youtube\.com/(watch\?|shorts/|embed/)|youtu\.be/|vimeo\.com/|player\.vimeo\.com/video/|facebook\.com/|fb\.watch/)\S*$'
     and char_length(p_url) <= 500
$$;
revoke all on function private.media_video_ok(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- read (classmates only)
create or replace function public.media_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.media_viewer(); appr boolean := private.memorial_can_approve(); org boolean := private.org_me() is not null;
begin
  if me is null then return null; end if;
  return jsonb_build_object(
    'can_approve', appr,
    'albums', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'description', a.description, 'sort', a.sort) order by a.sort, a.title)
                          from private.media_albums a), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', i.id, 'album_id', i.album_id, 'kind', i.kind, 'path', i.path, 'video_url', i.video_url,
                         'caption', i.caption, 'era', i.era, 'people', i.people, 'pending', i.status = 'pending',
                         'mine', i.added_by = me, 'created_at', i.created_at,
                         'added_by', case when org then (select r.display_name from public.roster r where r.id = i.added_by) end)
                       order by i.created_at desc)
                         from private.media_items i
                        where i.status = 'approved' or i.added_by = me or org), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- add
create or replace function public.media_submit(p_kind text, p_path text, p_video_url text, p_album uuid default null,
                                               p_caption text default null, p_era text default null, p_people text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.media_viewer(); appr boolean := private.memorial_can_approve(); v uuid;
  c text := nullif(btrim(p_caption), ''); e text := nullif(btrim(p_era), ''); pp text := nullif(btrim(p_people), ''); u text := nullif(btrim(p_video_url), '');
begin
  if me is null then raise exception 'Please sign in with your class name to add to Media.'; end if;
  if p_kind = 'photo' then
    if p_path !~ '^uploads/media/[A-Za-z0-9._-]+$' then raise exception 'Bad photo path.'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'missing-photos' and o.name = p_path and o.owner_id = auth.uid()::text) then
      raise exception 'Photo upload not found. Please try again.';
    end if;
    u := null;
  elsif p_kind = 'video' then
    if u is null or not private.media_video_ok(u) then raise exception 'Please paste a YouTube, Vimeo or Facebook video link.'; end if;
  else
    raise exception 'Unknown kind.';
  end if;
  if char_length(c) > 300 then raise exception 'Please keep the caption under 300 characters.'; end if;
  if char_length(e) > 40 then raise exception 'Please keep the year or era short (40 characters).'; end if;
  if char_length(pp) > 200 then raise exception 'Please keep "who''s in it" under 200 characters.'; end if;
  if p_album is not null and not exists (select 1 from private.media_albums where id = p_album) then raise exception 'Album not found.'; end if;
  if not appr and (select count(*) from private.media_items where added_by = me and status = 'pending') >= 20 then
    raise exception 'You have 20 items waiting for approval already. Please try again once they are reviewed.';
  end if;
  insert into private.media_items (album_id, kind, path, video_url, caption, era, people, status, added_by, reviewed_by)
  values (p_album, p_kind, case when p_kind = 'photo' then p_path end, u, c, e, pp,
          case when appr then 'approved' else 'pending' end, me, case when appr then me end)
  returning id into v;
  perform private.org_log(me, 'media', null, null, null, null,
    case when appr then 'media ' || p_kind || ' added' else 'media ' || p_kind || ' waiting for approval' end, jsonb_build_object('id', v));
  return v;
end $$;

create or replace function public.media_withdraw(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.media_viewer();
begin
  if me is null then raise exception 'Please sign in.'; end if;
  delete from private.media_items where id = p_id and added_by = me and status = 'pending';
end $$;

-- ---------------------------------------------------------------- approvers
create or replace function public.org_media_review(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); it private.media_items;
begin
  if not private.memorial_can_approve() then raise exception 'Only Derek (Media), Ralph, John or Frank can approve or remove Media items.'; end if;
  select * into it from private.media_items where id = p_id;
  if it.id is null then raise exception 'Item not found.'; end if;
  if p_approve then
    update private.media_items set status = 'approved', reviewed_by = me where id = p_id and status = 'pending';
    if found then perform private.org_log(me, 'media', null, (select display_name from public.roster where id = it.added_by), null, null, 'media approved', jsonb_build_object('id', p_id)); end if;
  else
    delete from private.media_items where id = p_id;
    perform private.org_log(me, 'media', null, (select display_name from public.roster where id = it.added_by), null, null,
      case when it.status = 'pending' then 'media turned down' else 'media removed' end, jsonb_build_object('id', p_id));
  end if;
end $$;

create or replace function public.org_media_edit(p_id uuid, p_album uuid, p_caption text, p_era text, p_people text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any');
begin
  if not private.memorial_can_approve() then raise exception 'Only Derek (Media), Ralph, John or Frank can edit Media items.'; end if;
  if p_album is not null and not exists (select 1 from private.media_albums where id = p_album) then raise exception 'Album not found.'; end if;
  update private.media_items set album_id = p_album, caption = nullif(btrim(left(p_caption, 300)), ''),
         era = nullif(btrim(left(p_era, 40)), ''), people = nullif(btrim(left(p_people, 200)), '')
   where id = p_id;
end $$;

-- Create (p_id null), rename, or delete (p_delete) an album. Deleting keeps its items (they move to "No album").
create or replace function public.org_media_album_save(p_id uuid, p_title text, p_description text default null, p_sort integer default 0, p_delete boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); v uuid; t text := btrim(coalesce(p_title, ''));
begin
  if not private.memorial_can_approve() then raise exception 'Only Derek (Media), Ralph, John or Frank can manage albums.'; end if;
  if p_delete then
    delete from private.media_albums where id = p_id;
    perform private.org_log(me, 'media', null, null, null, null, 'media album removed', jsonb_build_object('id', p_id));
    return null;
  end if;
  if char_length(t) < 1 or char_length(t) > 80 then raise exception 'Album names are 1 to 80 characters.'; end if;
  if p_id is null then
    insert into private.media_albums (title, description, sort, created_by) values (t, nullif(btrim(left(p_description, 300)), ''), coalesce(p_sort, 0), me) returning id into v;
    perform private.org_log(me, 'media', null, t, null, null, 'media album added', jsonb_build_object('id', v));
  else
    update private.media_albums set title = t, description = nullif(btrim(left(p_description, 300)), ''), sort = coalesce(p_sort, 0) where id = p_id returning id into v;
    if v is null then raise exception 'Album not found.'; end if;
  end if;
  return v;
end $$;

-- Waiting count for the approvers' reminder.
create or replace function public.org_media_waiting() returns integer
language sql stable security definer set search_path = '' as $$
  select case when private.memorial_can_approve() then (select count(*)::int from private.media_items where status = 'pending') else 0 end
$$;

revoke all on function public.media_list(), public.media_submit(text, text, text, uuid, text, text, text), public.media_withdraw(uuid),
  public.org_media_review(uuid, boolean), public.org_media_edit(uuid, uuid, text, text, text),
  public.org_media_album_save(uuid, text, text, integer, boolean), public.org_media_waiting() from public, anon;
grant execute on function public.media_list(), public.media_submit(text, text, text, uuid, text, text, text), public.media_withdraw(uuid),
  public.org_media_review(uuid, boolean), public.org_media_edit(uuid, uuid, text, text, text),
  public.org_media_album_save(uuid, text, text, integer, boolean), public.org_media_waiting() to authenticated;

-- Storage read rule: Media photos only for signed-in classmates/organizers once approved (organizers also waiting ones;
-- senders read their own through the existing owner rule).
create or replace function public.missing_photo_approved(p_path text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from missing_photos m where m.storage_path = p_path and m.status = 'approved')
      or exists (select 1 from private.memorials x where x.photo_path = p_path and (x.photo_status = 'approved' or private.org_me() is not null))
      or exists (select 1 from private.memorial_photos g where g.path = p_path and (g.status = 'approved' or private.org_me() is not null))
      or exists (select 1 from private.media_items i where i.path = p_path
                  and ((i.status = 'approved' and private.media_viewer() is not null) or private.org_me() is not null))
$function$;
