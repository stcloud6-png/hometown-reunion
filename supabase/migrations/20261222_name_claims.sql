-- Claiming a name: at once only when the sign-in email is already on file for that name; otherwise an organizer checks it first.
-- Until then the name stays unclaimed and the person has no classmate access. Replaces the automatic yearbook-name sign-up (2026-12-09).
-- Names that carry organizer rights can only be approved by a top-level organizer.
create table private.name_claims (
  id uuid primary key default gen_random_uuid(),
  roster_id uuid not null references public.roster(id) on delete cascade,
  email text not null check (email = lower(email)),
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.roster(id) on delete set null,
  decided_at timestamptz
);
create unique index name_claims_one_pending on private.name_claims (email) where status = 'pending';
create index name_claims_roster on private.name_claims (roster_id);
alter table private.name_claims enable row level security;
revoke all on private.name_claims from public, anon, authenticated;

create or replace function private.email_on_file(p_roster_id uuid, p_email text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.directory d where d.roster_id = p_roster_id and lower(btrim(d.email)) = p_email)
      or exists (select 1 from private.directory_emails e where e.roster_id = p_roster_id and e.status = 'linked' and lower(btrim(e.email)) = p_email)
$$;
create or replace function private.claim_link(p_roster_id uuid, p_email text)
returns boolean language plpgsql security definer set search_path to '' as $$
begin
  update public.roster r set claimed_email = p_email, status = 'claimed',
         person_id = coalesce(r.person_id, (select p.id from public.people p where lower(p.email) = p_email
                                              and not exists (select 1 from public.roster x where x.person_id = p.id) limit 1))
   where r.id = p_roster_id and r.status = 'unclaimed' and r.claimed_email is null;
  return found;
end $$;
revoke all on function private.email_on_file(uuid, text), private.claim_link(uuid, text) from public, anon, authenticated;

drop function public.claim_roster_name(uuid);
create function public.claim_roster_name(p_roster_id uuid)
returns text language plpgsql security definer set search_path to '' as $$
declare v_email text := public.app_current_email(); r public.roster;
begin
  if v_email is null then raise exception 'sign-in required'; end if;
  if exists (select 1 from public.roster x where lower(x.claimed_email) = v_email) then raise exception 'this email has already claimed a name'; end if;
  select * into r from public.roster x where x.id = p_roster_id for update;
  if r.id is null or r.status <> 'unclaimed' or r.claimed_email is not null then raise exception 'that name is already claimed'; end if;
  if private.email_on_file(r.id, v_email) then
    if not private.claim_link(r.id, v_email) then raise exception 'that name is already claimed'; end if;
    update private.name_claims set status = 'withdrawn', decided_at = now() where email = v_email and status = 'pending';
    perform private.org_log(null, 'name_claim', r.id, r.display_name, null, 'self', 'email on file');
    return 'claimed';
  end if;
  if exists (select 1 from private.name_claims c where c.email = v_email and c.roster_id = r.id and c.status = 'pending') then return 'pending'; end if;
  if (select count(*) from private.name_claims c where c.email = v_email and c.status = 'rejected') >= 3
     or (select count(*) from private.name_claims c where c.email = v_email and c.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too many requests';
  end if;
  update private.name_claims set status = 'withdrawn', decided_at = now() where email = v_email and status = 'pending';
  insert into private.name_claims (roster_id, email) values (r.id, v_email);
  perform private.org_log(null, 'name_claim', r.id, r.display_name, null, 'self', 'waiting');
  return 'pending';
end $$;
revoke all on function public.claim_roster_name(uuid) from public, anon;
grant execute on function public.claim_roster_name(uuid) to authenticated;

create or replace function public.request_roster_name(p_name text)
returns uuid language plpgsql security definer set search_path to '' as $$
declare v_email text := public.app_current_email(); v_id uuid; v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')); yb text;
begin
  if v_email is null then raise exception 'sign-in required'; end if;
  if length(v_name) < 3 then raise exception 'name too short'; end if;
  if length(v_name) > 120 then raise exception 'name too long'; end if;
  if exists (select 1 from public.roster x where lower(x.claimed_email) = v_email) then raise exception 'this email has already claimed a name'; end if;
  select y.name into yb from public.yearbook_names y
   where lower(regexp_replace(y.name, '\s+', ' ', 'g')) = lower(v_name) and y.page is not null and not ('RIP' = any(y.categories)) limit 1;
  -- Already on the class list: same check as picking the name there.
  select x.id into v_id from public.roster x
   where x.status = 'unclaimed' and x.claimed_email is null
     and (lower(x.display_name) = lower(v_name) or (yb is not null and x.yearbook_name = yb and x.yearbook_confirmed)) limit 1;
  if v_id is not null then perform public.claim_roster_name(v_id); return v_id; end if;
  update private.name_claims set status = 'withdrawn', decided_at = now() where email = v_email and status = 'pending';
  insert into public.roster (display_name, sources, status, claimed_email, person_id)
  values (coalesce(yb, v_name), '{self}', 'pending_review', v_email,
          (select p.id from public.people p where lower(p.email) = v_email and not exists (select 1 from public.roster x where x.person_id = p.id) limit 1))
  returning id into v_id;
  perform private.org_log(null, 'name_claim', v_id, coalesce(yb, v_name), null, 'new', 'waiting');
  return v_id;
end $$;
revoke all on function public.request_roster_name(text) from public, anon;
grant execute on function public.request_roster_name(text) to authenticated;

-- Waiting for approval is not the same as having a name.
create or replace function public.app_has_claimed_name()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.app_current_email() is not null
     and exists (select 1 from roster r where r.status = 'claimed' and lower(r.claimed_email) = public.app_current_email()) $$;

create or replace function public.confirm_my_yearbook(p_yes boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  update roster set yearbook_confirmed = p_yes, yearbook_name = case when p_yes then yearbook_name else null end
   where status = 'claimed' and lower(claimed_email) = public.app_current_email();
end $$;

create or replace function public.my_missing_photo()
returns table(eligible boolean, photo_id uuid, storage_path text, status text)
language sql stable security definer set search_path to 'public' as $$
  select (r.yearbook_name is null or not r.yearbook_confirmed), m.id, m.storage_path, m.status
    from roster r
    left join lateral (select * from missing_photos x where x.roster_id = r.id and x.status in ('pending','approved')
                       order by x.created_at desc limit 1) m on true
   where public.app_current_email() is not null and r.status = 'claimed' and lower(r.claimed_email) = public.app_current_email()
   limit 1 $$;

create or replace function public.submit_missing_photo(p_path text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_email text := public.app_current_email(); v_roster roster%rowtype; v_id uuid;
begin
  if v_email is null then raise exception 'sign-in required'; end if;
  select * into v_roster from roster where status = 'claimed' and lower(claimed_email) = v_email limit 1;
  if not found then raise exception 'claim your name first'; end if;
  if v_roster.yearbook_name is not null and v_roster.yearbook_confirmed then raise exception 'you already have a yearbook portrait'; end if;
  if p_path not like 'uploads/%' then raise exception 'bad path'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'missing-photos' and o.name = p_path) then raise exception 'upload not found'; end if;
  update missing_photos set status = 'replaced', reviewed_at = now() where roster_id = v_roster.id and status = 'pending';
  insert into missing_photos (roster_id, storage_path, status, uploaded_by) values (v_roster.id, p_path, 'pending', v_email) returning id into v_id;
  return v_id;
end $$;

-- Someone waiting sees the name they asked for, marked as waiting (nothing else).
create or replace function public.my_roster()
returns table(id uuid, display_name text, status text, yearbook_name text, yearbook_confirmed boolean, page integer, box jsonb)
language sql stable security definer set search_path to 'public' as $$
  select * from (
    select r.id, r.display_name, r.status, r.yearbook_name, r.yearbook_confirmed, y.page, y.box
      from roster r left join yearbook_names y on y.name = r.yearbook_name
     where public.app_current_email() is not null and lower(r.claimed_email) = public.app_current_email()
    union all
    select r.id, r.display_name, 'pending_review', null, false, null, null
      from private.name_claims c join roster r on r.id = c.roster_id
     where c.status = 'pending' and c.email = public.app_current_email()) q
   limit 1 $$;

create function public.org_pending_claims()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.org_require('names');
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', r.display_name, 'email', c.email, 'created_at', c.created_at,
             'has_email_on_file', exists (select 1 from public.directory d where d.roster_id = r.id and nullif(btrim(d.email), '') is not null),
             'organizer_name', exists (select 1 from private.organizers o where o.roster_id = r.id),
             'can_approve', private.org_top() is not null or not exists (select 1 from private.organizers o where o.roster_id = r.id)) order by c.created_at)
      from private.name_claims c join public.roster r on r.id = c.roster_id where c.status = 'pending'), '[]'::jsonb);
end $$;
create function public.org_review_claim(p_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare v uuid := private.org_require('names'); c private.name_claims; nm text;
begin
  if p_approve is null then raise exception 'p_approve required'; end if;
  select * into c from private.name_claims where id = p_id for update;
  if c.id is null or c.status <> 'pending' then raise exception 'That request is no longer waiting.'; end if;
  select display_name into nm from public.roster where id = c.roster_id;
  if p_approve then
    if exists (select 1 from private.organizers o where o.roster_id = c.roster_id) and private.org_top() is null then
      raise exception 'This name has organizer rights, so only Ralph, John or Frank can approve it.';
    end if;
    if exists (select 1 from public.roster x where lower(x.claimed_email) = c.email) then raise exception 'This email is already linked to another name.'; end if;
    if not private.claim_link(c.roster_id, c.email) then raise exception 'That name is already claimed.'; end if;
  end if;
  update private.name_claims set status = case when p_approve then 'approved' else 'rejected' end, decided_by = v, decided_at = now() where id = c.id;
  perform private.org_log(v, 'name_claim', c.roster_id, nm, null, 'waiting', case when p_approve then 'approved' else 'rejected' end);
end $$;
revoke all on function public.org_pending_claims(), public.org_review_claim(uuid, boolean) from public, anon;
grant execute on function public.org_pending_claims(), public.org_review_claim(uuid, boolean) to authenticated;
