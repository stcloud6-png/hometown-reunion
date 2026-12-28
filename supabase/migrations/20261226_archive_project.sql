-- "Class AI project" section of the Media page: classmates offer to help, send yearbook pages and school newspapers,
-- and see what has come in and what is still needed. Kept apart from the main Media collection (own tables, own bucket).
-- New objects only; nothing existing changes. No AI is involved: this only collects material.
--  * Who sees it: signed-in classmates with a claimed name, and organizers (private.media_viewer, as for Media).
--  * Classmates see the list, titles and who sent what. The files and links open only for organizers and the sender.
--  * Derek (Media), Ralph, John and Frank (private.memorial_can_approve) check items and edit the list.
-- Rollback: see the end of this file.

create table private.archive_needs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  detail text check (char_length(detail) <= 300),
  state text not null default 'needed' check (state in ('needed', 'partly', 'have')),
  sort integer not null default 0
);
create table private.archive_items (
  id uuid primary key default gen_random_uuid(),
  need_id uuid references private.archive_needs(id) on delete set null,
  kind text not null check (kind in ('file', 'link', 'promise')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  note text check (char_length(note) <= 500),
  paths text[] not null default '{}' check (cardinality(paths) <= 20),
  url text check (url ~ '^https://\S+$' and char_length(url) <= 500),
  status text not null default 'pending' check (status in ('pending', 'received')),
  added_by uuid not null,
  reviewed_by uuid,
  created_at timestamptz not null default now(),
  check ((kind = 'file') = (cardinality(paths) > 0)),
  check ((kind = 'link') = (url is not null))
);
create index archive_items_need on private.archive_items (need_id);
create table private.archive_people (
  roster_id uuid primary key,
  ways text[] not null default '{}' check (ways <@ array['items', 'scan', 'names', 'test']),
  leave_out boolean not null default false,
  note text check (char_length(note) <= 500),
  updated_at timestamptz not null default now()
);
alter table private.archive_needs enable row level security;
alter table private.archive_items enable row level security;
alter table private.archive_people enable row level security;
revoke all on private.archive_needs, private.archive_items, private.archive_people from public, anon, authenticated;

insert into private.archive_needs (sort, title, detail, state) values
  (10, 'Parrakeet, 1986–87 (senior year)', 'Any issue of the school newspaper, whole or just a page.', 'needed'),
  (20, 'Parrakeet, 1985–86 (junior year)', 'Any issue, whole or just a page.', 'needed'),
  (30, 'Parrakeet, 1984–85 (sophomore year)', 'Any issue, whole or just a page.', 'needed'),
  (40, 'Parrakeet or school paper, 1983–84 (freshman year)', 'Any issue, whole or just a page.', 'needed'),
  (50, '1987 yearbook: football pages', 'Sharper scans of the football spreads (pages 79–82 on this site). Ours are too small to read.', 'needed'),
  (60, '1987 yearbook: track page', 'A sharper scan of page 96 on this site.', 'needed'),
  (70, 'Junior year yearbook (1985–86)', 'We have used some pages. A full, sharp copy is still needed.', 'partly'),
  (80, 'Sophomore year yearbook (1984–85)', 'A full copy, or the pages with our class.', 'needed'),
  (90, 'Freshman year yearbook (1983–84)', 'We have used some pages. A full, sharp copy is still needed.', 'partly'),
  (100, 'Programs, flyers and clippings', 'Games, plays, concerts, prom, graduation, 1983 to 1987.', 'needed');

-- Private bucket: 10 MB a file, pictures and PDFs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('class-archive', 'class-archive', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']) on conflict (id) do nothing;

-- Room check: 600 MB for the whole project and 200 files a person, so the free storage plan can't fill up.
create function public.archive_upload_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.media_viewer() is not null
     and (select count(*) from storage.objects where bucket_id = 'class-archive' and owner_id = auth.uid()::text) < 200
     and (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where bucket_id = 'class-archive') < 600 * 1048576::bigint
$$;
create function public.archive_can_read(p_owner text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.org_me() is not null or (private.media_viewer() is not null and p_owner = auth.uid()::text)
$$;
create policy "class archive upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'class-archive' and name ~ '^project/[A-Za-z0-9-]+\.(jpg|pdf)$' and public.archive_upload_ok());
create policy "class archive read" on storage.objects for select to authenticated
  using (bucket_id = 'class-archive' and public.archive_can_read(owner_id));

create function public.archive_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.media_viewer(); appr boolean := private.memorial_can_approve(); org boolean := private.org_me() is not null;
begin
  if me is null then return null; end if;
  return jsonb_build_object(
    'can_approve', appr, 'is_org', org,
    'needs', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'detail', n.detail, 'state', n.state, 'sort', n.sort) order by n.sort, n.title)
                         from private.archive_needs n), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', i.id, 'need_id', i.need_id, 'kind', i.kind, 'title', i.title, 'pages', cardinality(i.paths),
                         'pending', i.status = 'pending', 'mine', i.added_by = me, 'created_at', i.created_at,
                         'added_by', (select r.display_name from public.roster r where r.id = i.added_by),
                         'note', case when org or i.added_by = me then i.note end,
                         'paths', case when org or i.added_by = me then to_jsonb(i.paths) else '[]'::jsonb end,
                         'url', case when org or i.added_by = me then i.url end) order by i.created_at desc)
                         from private.archive_items i where i.status = 'received' or i.added_by = me or org), '[]'::jsonb),
    'helpers', (select count(*) from private.archive_people where cardinality(ways) > 0 and not leave_out),
    'me', (select jsonb_build_object('ways', p.ways, 'leave_out', p.leave_out, 'note', p.note) from private.archive_people p where p.roster_id = me),
    'people', case when org then coalesce((select jsonb_agg(jsonb_build_object('name', r.display_name, 'ways', p.ways, 'leave_out', p.leave_out, 'note', p.note) order by r.display_name)
                                             from private.archive_people p join public.roster r on r.id = p.roster_id
                                            where cardinality(p.ways) > 0 or p.leave_out or p.note is not null), '[]'::jsonb) end);
end $$;

create function public.archive_submit(p_kind text, p_need uuid, p_title text, p_note text default null, p_paths text[] default '{}', p_url text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.media_viewer(); appr boolean := private.memorial_can_approve(); v uuid;
  t text := btrim(coalesce(p_title, '')); n text := nullif(btrim(p_note), ''); u text := nullif(btrim(p_url), ''); ps text[] := coalesce(p_paths, '{}');
begin
  if me is null then raise exception 'Please sign in with your class name to help with the project.'; end if;
  if p_kind is null or p_kind not in ('file', 'link', 'promise') then raise exception 'Unknown kind.'; end if;
  if char_length(t) not between 1 and 120 then raise exception 'Please say what it is, in 1 to 120 characters.'; end if;
  if char_length(n) > 500 then raise exception 'Please keep the note under 500 characters.'; end if;
  if p_need is not null and not exists (select 1 from private.archive_needs where id = p_need) then raise exception 'That item is no longer on the list. Please pick again.'; end if;
  if p_kind = 'file' then
    u := null;
    if cardinality(ps) not between 1 and 20 then raise exception 'Please send 1 to 20 files at a time.'; end if;
    if exists (select 1 from unnest(ps) x where not exists (select 1 from storage.objects o where o.bucket_id = 'class-archive' and o.name = x and o.owner_id = auth.uid()::text))
       or exists (select 1 from private.archive_items i where i.paths && ps) then
      raise exception 'File upload not found. Please try again.';
    end if;
  else
    ps := '{}';
    if p_kind = 'promise' then u := null;
    elsif u is null or u !~ '^https://\S+$' or char_length(u) > 500 then raise exception 'Please paste a link that starts with https://'; end if;
  end if;
  if not appr and (select count(*) from private.archive_items where added_by = me and status = 'pending') >= 20 then
    raise exception 'You have 20 items waiting already. Thank you! Please try again once they are checked.';
  end if;
  insert into private.archive_items (need_id, kind, title, note, paths, url, status, added_by, reviewed_by)
  values (p_need, p_kind, t, n, ps, u, case when appr then 'received' else 'pending' end, me, case when appr then me end) returning id into v;
  perform private.org_log(me, 'archive', null, t, null, null, 'archive ' || p_kind || ' sent', jsonb_build_object('id', v));
  return v;
end $$;

create function public.archive_withdraw(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.media_viewer();
begin
  if me is null then raise exception 'Please sign in.'; end if;
  delete from private.archive_items where id = p_id and added_by = me;
end $$;

create function public.archive_me_save(p_ways text[], p_leave_out boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.media_viewer(); w text[] := case when p_leave_out then '{}' else coalesce(p_ways, '{}') end;
begin
  if me is null then raise exception 'Please sign in with your class name first.'; end if;
  if char_length(btrim(p_note)) > 500 then raise exception 'Please keep the note under 500 characters.'; end if;
  insert into private.archive_people (roster_id, ways, leave_out, note) values (me, w, coalesce(p_leave_out, false), nullif(btrim(p_note), ''))
  on conflict (roster_id) do update set ways = excluded.ways, leave_out = excluded.leave_out, note = excluded.note, updated_at = now();
end $$;

create function public.org_archive_review(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); it private.archive_items;
begin
  if not private.memorial_can_approve() then raise exception 'Only Derek (Media), Ralph, John or Frank can check project items.'; end if;
  select * into it from private.archive_items where id = p_id;
  if it.id is null then raise exception 'Item not found.'; end if;
  if p_accept then update private.archive_items set status = 'received', reviewed_by = me where id = p_id;
  else delete from private.archive_items where id = p_id; end if;
  perform private.org_log(me, 'archive', null, it.title, null, null, case when p_accept then 'archive accepted' else 'archive removed' end, jsonb_build_object('id', p_id));
end $$;

create function public.org_archive_need_save(p_id uuid, p_title text, p_detail text, p_state text, p_delete boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('any'); v uuid; t text := btrim(coalesce(p_title, ''));
begin
  if not private.memorial_can_approve() then raise exception 'Only Derek (Media), Ralph, John or Frank can change the list.'; end if;
  if p_delete then
    delete from private.archive_needs where id = p_id returning id into v;
  else
    if char_length(t) not between 1 and 80 then raise exception 'Titles are 1 to 80 characters.'; end if;
    if p_state is null or p_state not in ('needed', 'partly', 'have') then raise exception 'Unknown status.'; end if;
    if p_id is null then
      insert into private.archive_needs (title, detail, state, sort)
      values (t, nullif(btrim(left(p_detail, 300)), ''), p_state, (select coalesce(max(sort), 0) + 10 from private.archive_needs)) returning id into v;
    else
      update private.archive_needs set title = t, detail = nullif(btrim(left(p_detail, 300)), ''), state = p_state where id = p_id returning id into v;
    end if;
  end if;
  if v is null then raise exception 'Not found. Please refresh.'; end if;
  perform private.org_log(me, 'archive', null, t, null, null, case when p_delete then 'archive need removed' else 'archive need saved' end, jsonb_build_object('id', v));
  return v;
end $$;

revoke all on function public.archive_upload_ok(), public.archive_can_read(text), public.archive_overview(), public.archive_submit(text, uuid, text, text, text[], text),
  public.archive_withdraw(uuid), public.archive_me_save(text[], boolean, text), public.org_archive_review(uuid, boolean),
  public.org_archive_need_save(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.archive_upload_ok(), public.archive_can_read(text), public.archive_overview(), public.archive_submit(text, uuid, text, text, text[], text),
  public.archive_withdraw(uuid), public.archive_me_save(text[], boolean, text), public.org_archive_review(uuid, boolean),
  public.org_archive_need_save(uuid, text, text, text, boolean) to authenticated;

-- Rollback: drop the two storage policies, the 8 functions above and the 3 private.archive_* tables; empty and delete the class-archive bucket.
