-- 2026-12-11 (owner): photos added on the In Memory page (e.g. by Ralph) also show on the Missing photos page.
-- missing_photos_public: when a classmate has no approved Missing photo, use their approved memorial photo.
create or replace function public.missing_photos_public()
returns table(id uuid, display_name text, storage_path text, watermark text, titles text[], rip boolean, honorary boolean)
language sql stable security definer set search_path to 'public' as $function$
  select coalesce(m.id, r.id), r.display_name,
         coalesce(m.storage_path, (select x.photo_path from private.memorials x where x.key = 'r:' || r.id and x.photo_status = 'approved')),
         case when r.status = 'memorial' then null else public.watermark_for(r.organizer_status, r.tshirt_size, p.yacht_status) end,
         r.titles, r.status = 'memorial', r.honorary
    from roster r
    left join missing_photos m on m.roster_id = r.id and m.status = 'approved'
    left join people p on p.id = r.person_id and not p.hidden and not p.is_test
   where r.status <> 'pending_review'
     and not (r.status = 'memorial' and r.yearbook_name is not null and r.yearbook_confirmed
              and exists (select 1 from yearbook_names y where y.name = r.yearbook_name and y.page is not null))
     and (m.id is not null or cardinality(r.titles) > 0 or r.status = 'memorial' or r.honorary
          or (r.organizer_status is not null and not (r.yearbook_name is not null and r.yearbook_confirmed)))
   order by r.display_name
$function$;
