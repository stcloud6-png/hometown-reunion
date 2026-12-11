-- 2026-12-11 (owner): organizers can add a photo on a "Photo coming soon" card in Missing photos.
-- The photo goes live right away and is noted in the organizer log (action 'missing_photo').
-- Only for a card that has no approved photo yet, so it never replaces a classmate's own photo.
create or replace function public.org_add_missing_photo(p_roster_id uuid, p_path text)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  me uuid := private.org_require('any');
  nm text;
  v_id uuid;
begin
  select r.display_name into nm from public.roster r where r.id = p_roster_id and r.status <> 'pending_review';
  if nm is null then raise exception 'That classmate is not on the Missing photos page.'; end if;
  if p_path !~ '^uploads/organizer/[A-Za-z0-9._-]+$' then raise exception 'Bad photo path.'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'missing-photos' and o.name = p_path
                 and o.owner_id = (select auth.uid())::text) then
    raise exception 'Upload not found.';
  end if;
  if exists (select 1 from public.missing_photos m where m.roster_id = p_roster_id and m.status = 'approved') then
    raise exception 'This classmate already has a photo.';
  end if;
  insert into public.missing_photos (roster_id, storage_path, status, uploaded_by, reviewed_at)
  values (p_roster_id, p_path, 'approved', public.app_current_email(), now())
  returning id into v_id;
  perform private.org_log(me, 'missing_photo', p_roster_id, nm, null, null, 'photo added', null);
  return v_id;
end $function$;

revoke all on function public.org_add_missing_photo(uuid, text) from public, anon;
grant execute on function public.org_add_missing_photo(uuid, text) to authenticated;
