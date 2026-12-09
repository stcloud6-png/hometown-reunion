-- 2026-12-09 (owner):
--  1. New sign-ups whose typed name matches a yearbook portrait are accepted straight away (as if they were on the
--     starting class list). Only names that are on neither list wait for an organizer.
--  2. In Memory page: every RIP classmate, with the year (or date) of passing as a watermark and an optional memorial photo.
--     Organizers fill in dates and photos; photos from Ralph, John, Frank (top level) or the Media organizer go live
--     at once, others wait for one of them.
--  3. RIP classmates who have a yearbook portrait no longer also appear on the Missing photos page.

-- ---------------------------------------------------------------- 1. yearbook match = accepted
create or replace function public.request_roster_name(p_name text)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v_email text := public.app_current_email(); v_id uuid; v_name text := btrim(p_name); y public.yearbook_names; r public.roster;
begin
  if v_email is null then raise exception 'sign-in required'; end if;
  if length(v_name) < 3 then raise exception 'name too short'; end if;
  if exists (select 1 from roster where lower(claimed_email) = v_email) then raise exception 'this email has already claimed a name'; end if;
  -- Exact yearbook match (case and extra spaces ignored), portrait not taken, not a classmate we've lost.
  select * into y from yearbook_names
   where lower(regexp_replace(name, '\s+', ' ', 'g')) = lower(regexp_replace(v_name, '\s+', ' ', 'g')) and page is not null
     and not ('RIP' = any(categories))
   limit 1;
  if y.name is not null then
    select * into r from roster where yearbook_name = y.name and (yearbook_confirmed or lower(display_name) = lower(y.name)) limit 1;
    if r.id is not null and r.claimed_email is null and r.status = 'unclaimed' then
      update roster set claimed_email = v_email, status = 'claimed', yearbook_confirmed = true,
             person_id = coalesce(person_id, (select id from people where lower(email) = v_email limit 1))
       where id = r.id;
      perform private.org_log(null, 'new_name', r.id, r.display_name, null, 'self', 'approved: ' || y.name, jsonb_build_object('auto', 'yearbook match'));
      return r.id;
    elsif r.id is null then
      insert into roster (display_name, sources, status, claimed_email, person_id, yearbook_name, yearbook_confirmed)
      values (y.name, '{self,yearbook}', 'claimed', v_email, (select id from people where lower(email) = v_email limit 1), y.name, true)
      returning id into v_id;
      perform private.org_log(null, 'new_name', v_id, y.name, null, 'self', 'approved: ' || y.name, jsonb_build_object('auto', 'yearbook match'));
      return v_id;
    end if;
    -- portrait already claimed by someone else: falls through to organizer review
  end if;
  insert into roster (display_name, sources, status, claimed_email, person_id)
  values (v_name, '{self}', 'pending_review', v_email, (select id from people where lower(email) = v_email limit 1))
  returning id into v_id;
  return v_id;
end $function$;

-- ---------------------------------------------------------------- 2. In Memory
create table if not exists private.memorials (
  key text primary key,               -- 'yb:<yearbook name>' or 'r:<roster id>'
  died_year integer check (died_year between 1987 and 2100),
  died_on date,
  photo_path text,
  photo_status text check (photo_status in ('pending', 'approved')),
  photo_by uuid,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table private.memorials enable row level security;
revoke all on private.memorials from public, anon, authenticated;

-- Everyone RIP: yearbook portraits marked RIP (with any linked roster name), plus memorial roster names without a portrait.
create or replace function private.memorial_people()
returns table(key text, name text, yearbook_name text, page integer, box jsonb, roster_id uuid)
language sql stable security definer set search_path = '' as $$
  select 'yb:' || y.name, coalesce(r.display_name, y.name), y.name, y.page, y.box, r.id
    from public.yearbook_names y
    left join lateral (select x.id, x.display_name from public.roster x where x.yearbook_name = y.name and x.yearbook_confirmed and x.status <> 'pending_review' limit 1) r on true
   where 'RIP' = any(y.categories) and y.page is not null
  union all
  select 'r:' || r.id, r.display_name, null, null, null, r.id
    from public.roster r
   where r.status = 'memorial' and not (r.yearbook_name is not null and r.yearbook_confirmed
         and exists (select 1 from public.yearbook_names y where y.name = r.yearbook_name and y.page is not null))
$$;
revoke all on function private.memorial_people() from public, anon, authenticated;

create or replace function private.memorial_can_approve() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.organizers o where o.roster_id = private.org_me() and (o.top_level or o.role_title ilike 'media%'))
$$;
revoke all on function private.memorial_can_approve() from public, anon, authenticated;

-- Public list for the In Memory page.
create or replace function public.memorial_list()
returns table(key text, name text, yearbook_name text, page integer, box jsonb, photo_path text, missing_photo_path text,
              died_year integer, died_on date, photo_pending boolean)
language sql stable security definer set search_path = '' as $$
  select p.key, p.name, p.yearbook_name, p.page, p.box,
         case when m.photo_status = 'approved' or (m.photo_status = 'pending' and private.org_me() is not null) then m.photo_path end,
         (select mp.storage_path from public.missing_photos mp where mp.roster_id = p.roster_id and mp.status = 'approved' order by mp.reviewed_at desc nulls last limit 1),
         m.died_year, m.died_on,
         coalesce(m.photo_status = 'pending', false) and private.org_me() is not null
    from private.memorial_people() p
    left join private.memorials m on m.key = p.key
   order by coalesce(m.died_on, make_date(m.died_year, 1, 1)) nulls last, p.name
$$;
grant execute on function public.memorial_list() to anon, authenticated;

-- Organizers: year and/or exact date, and a memorial photo (already uploaded to uploads/memorial/...).
create or replace function public.org_memorial_set(p_key text, p_year integer, p_date date, p_photo_path text default null, p_clear_photo boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('rip'); nm text; old private.memorials; y integer := coalesce(extract(year from p_date)::int, p_year);
begin
  select name into nm from private.memorial_people() where key = p_key;
  if nm is null then raise exception 'Not on the In Memory page.'; end if;
  if y is not null and (y < 1987 or y > extract(year from now())::int) then raise exception 'Please enter a year between 1987 and now.'; end if;
  if p_date is not null and p_date > current_date then raise exception 'That date is in the future.'; end if;
  if p_photo_path is not null and p_photo_path !~ '^uploads/memorial/[A-Za-z0-9._-]+$' then raise exception 'Bad photo path.'; end if;
  select * into old from private.memorials where key = p_key;
  insert into private.memorials (key, died_year, died_on, photo_path, photo_status, photo_by, updated_by, updated_at)
  values (p_key, y, p_date,
          p_photo_path, case when p_photo_path is null then null when private.memorial_can_approve() then 'approved' else 'pending' end,
          case when p_photo_path is null then null else me end, me, now())
  on conflict (key) do update set
    died_year = excluded.died_year, died_on = excluded.died_on,
    photo_path = case when p_clear_photo then null when p_photo_path is not null then excluded.photo_path else private.memorials.photo_path end,
    photo_status = case when p_clear_photo then null when p_photo_path is not null then excluded.photo_status else private.memorials.photo_status end,
    photo_by = case when p_clear_photo then null when p_photo_path is not null then me else private.memorials.photo_by end,
    updated_by = me, updated_at = now();
  if (old.died_year is distinct from y) or (old.died_on is distinct from p_date) then
    perform private.org_log(me, 'memorial', null, nm, null, coalesce(old.died_on::text, old.died_year::text), coalesce(p_date::text, y::text), jsonb_build_object('key', p_key));
  end if;
  if p_photo_path is not null or p_clear_photo then
    perform private.org_log(me, 'memorial', null, nm, null, null, case when p_clear_photo then 'photo removed' when private.memorial_can_approve() then 'photo added' else 'photo waiting for approval' end, jsonb_build_object('key', p_key));
  end if;
end $$;

create or replace function public.org_memorial_approve_photo(p_key text, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.org_require('rip'); nm text;
begin
  if not private.memorial_can_approve() then raise exception 'Only Ralph, John, Frank or the Media organizer can approve memorial photos.'; end if;
  select name into nm from private.memorial_people() where key = p_key;
  update private.memorials set photo_status = case when p_approve then 'approved' end,
         photo_path = case when p_approve then photo_path end, updated_by = me, updated_at = now()
   where key = p_key and photo_status = 'pending';
  if found then perform private.org_log(me, 'memorial', null, nm, null, 'photo waiting', case when p_approve then 'photo approved' else 'photo turned down' end, jsonb_build_object('key', p_key)); end if;
end $$;

-- Who can approve (for the page's buttons).
create or replace function public.org_memorial_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('can_edit', private.org_me() is not null, 'can_approve', private.memorial_can_approve())
$$;

revoke all on function public.org_memorial_set(text, integer, date, text, boolean), public.org_memorial_approve_photo(text, boolean), public.org_memorial_me() from public, anon;
grant execute on function public.org_memorial_set(text, integer, date, text, boolean), public.org_memorial_approve_photo(text, boolean), public.org_memorial_me() to authenticated;

-- Memorial photos are readable once approved (same bucket and rule as Missing photos); organizers see pending ones.
create or replace function public.missing_photo_approved(p_path text)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from missing_photos m where m.storage_path = p_path and m.status = 'approved')
      or exists (select 1 from private.memorials x where x.photo_path = p_path and (x.photo_status = 'approved' or private.org_me() is not null))
$function$;

-- ---------------------------------------------------------------- 3. Missing photos: RIP with a portrait moves to In Memory
create or replace function public.missing_photos_public()
returns table(id uuid, display_name text, storage_path text, watermark text, titles text[], rip boolean, honorary boolean)
language sql stable security definer set search_path to 'public' as $function$
  select coalesce(m.id, r.id), r.display_name, m.storage_path,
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
