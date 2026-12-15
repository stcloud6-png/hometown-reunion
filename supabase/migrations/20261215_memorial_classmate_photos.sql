-- Classmates can send photos to a memorial page (owner-approved 2026-12-15).
--  * Any signed-in classmate with a claimed name uploads (the existing storage rule already lets them put
--    files under uploads/ and read back their own); every classmate photo waits for Derek (Media),
--    Ralph, John or Frank (private.memorial_can_approve). Nothing goes live on its own.
--  * Limits: 10 waiting photos per classmate, 60 photos per page, caption up to 200 characters.
--  * The file must be the sender's own upload (storage owner = the signed-in user).
--  * Classmates see their own waiting photos and can withdraw them; organizers see who sent each one.
--  * Approve / turn down / take down: the existing org_memorial_photo_review.
-- Backup before applying: private.bk_20261215b_functions (memorial_page).

alter table private.memorial_photos add column if not exists from_classmate boolean not null default false;

create or replace function public.memorial_photo_submit(p_key text, p_path text, p_caption text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.memorial_author(); nm text; v uuid; c text := nullif(btrim(p_caption), '');
begin
  if me is null then raise exception 'Please sign in with your claimed name to send photos.'; end if;
  select name into nm from private.memorial_people() where key = p_key;
  if nm is null then raise exception 'Not on the In Memory page.'; end if;
  if p_path !~ '^uploads/memorial/[A-Za-z0-9._-]+$' then raise exception 'Bad photo path.'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'missing-photos' and o.name = p_path and o.owner_id = auth.uid()::text) then
    raise exception 'Photo upload not found. Please try again.';
  end if;
  if char_length(c) > 200 then raise exception 'Please keep the caption under 200 characters.'; end if;
  if (select count(*) from private.memorial_photos where added_by = me and status = 'pending') >= 10 then
    raise exception 'You have 10 photos waiting for approval already. Please try again once they are reviewed.';
  end if;
  if (select count(*) from private.memorial_photos where key = p_key) >= 60 then raise exception 'This page already has 60 photos.'; end if;
  insert into private.memorial_photos (key, path, caption, status, added_by, from_classmate)
  values (p_key, p_path, c, 'pending', me, true) returning id into v;
  perform private.org_log(me, 'memorial', null, nm, null, null, 'gallery photo sent by a classmate', jsonb_build_object('key', p_key));
  return v;
end $$;

create or replace function public.memorial_photo_withdraw(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.memorial_author();
begin
  if me is null then raise exception 'Please sign in.'; end if;
  delete from private.memorial_photos where id = p_id and added_by = me and status = 'pending' and from_classmate;
end $$;

revoke all on function public.memorial_photo_submit(text, text, text), public.memorial_photo_withdraw(uuid) from public, anon;
grant execute on function public.memorial_photo_submit(text, text, text), public.memorial_photo_withdraw(uuid) to authenticated;

-- Page: own waiting photos for the sender; organizers also see who sent each photo.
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
    'bio', case when ctx.org is not null then m.bio end,
    'bio_link', case when ctx.org is not null then m.bio_link end,
    'bio_at', case when ctx.org is not null then m.bio_at end,
    'bio_by', case when ctx.org is not null then (select r.display_name from public.roster r where r.id = m.bio_by) end,
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'caption', ph.caption, 'pending', ph.status = 'pending',
                                 'mine', ph.added_by = ctx.me and ph.from_classmate,
                                 'sent_by', case when ctx.org is not null and ph.from_classmate then (select r.display_name from public.roster r where r.id = ph.added_by) end)
                               order by ph.created_at)
                          from private.memorial_photos ph
                         where ph.key = p.key and (ph.status = 'approved' or ctx.org is not null or (ph.added_by = ctx.me and ph.from_classmate))), '[]'::jsonb),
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
