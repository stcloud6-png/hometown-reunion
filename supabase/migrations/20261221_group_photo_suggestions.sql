-- 2026-12-21: classmates suggest names on the reunion class photos (owner); any organizer approves before a name shows.
-- Additive: one private table and five functions. People pick every name: no face recognition.
-- Rollback: drop the five functions, then drop table private.group_photo_suggestions;
create table private.group_photo_suggestions (
  id uuid primary key default gen_random_uuid(),
  photo text not null check (photo ~ '^groups/[0-9]{4}-[0-9a-f]{16}\.jpg$'),
  x numeric(5,2) not null check (x between 0 and 100),
  y numeric(5,2) not null check (y between 0 and 100),
  roster_id uuid references public.roster(id) on delete cascade,
  yearbook_name text references public.yearbook_names(name) on update cascade on delete cascade,
  suggested_by uuid not null references public.roster(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  reviewed_by uuid references public.roster(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((roster_id is null) <> (yearbook_name is null))
);
create unique index group_photo_suggestions_once on private.group_photo_suggestions (photo, suggested_by, coalesce(roster_id::text, yearbook_name)) where status = 'pending';
create index group_photo_suggestions_pending on private.group_photo_suggestions (created_at) where status = 'pending';
alter table private.group_photo_suggestions enable row level security;
revoke all on private.group_photo_suggestions from public, anon, authenticated;

create function public.group_photo_suggest(p_photo text, p_x numeric, p_y numeric, p_roster_id uuid, p_yearbook_name text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare me uuid := private.memorial_author(); v uuid; yb text := case when p_roster_id is null then p_yearbook_name end;
begin
  if me is null then raise exception 'claimed name required'; end if;
  if public.app_is_test_account() then raise exception 'The test account can''t suggest names.' using errcode = '42501'; end if;
  if p_roster_id is null and yb is null then raise exception 'Pick a name.'; end if;
  -- Only photos already on the reunion pages (each has tags), so nobody can queue made-up ones.
  if not exists (select 1 from private.group_photo_tags t where t.photo = p_photo) then raise exception 'Unknown photo.'; end if;
  if exists (select 1 from private.group_photo_tags t where t.photo = p_photo and (t.roster_id = p_roster_id or t.yearbook_name = yb)) then raise exception 'already tagged'; end if;
  if (select count(*) from private.group_photo_suggestions s where s.suggested_by = me and s.status = 'pending') >= 100 then raise exception 'too many waiting'; end if;
  insert into private.group_photo_suggestions (photo, x, y, roster_id, yearbook_name, suggested_by)
  values (p_photo, round(p_x, 2), round(p_y, 2), p_roster_id, yb, me) returning id into v;
  return v;
exception when unique_violation then raise exception 'already suggested';
end $$;

-- My own suggestions still waiting on one photo.
create function public.group_photo_my_suggestions(p_photo text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'x', s.x, 'y', s.y, 'name', coalesce(r.display_name, s.yearbook_name)) order by s.created_at), '[]'::jsonb)
    from private.group_photo_suggestions s left join public.roster r on r.id = s.roster_id
   where s.photo = p_photo and s.status = 'pending' and s.suggested_by = private.memorial_author()
$$;

create function public.group_photo_unsuggest(p_id uuid) returns void
language sql security definer set search_path to '' as $$
  delete from private.group_photo_suggestions where id = p_id and status = 'pending' and suggested_by = private.memorial_author()
$$;

create function public.org_group_suggestions() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.org_require('any');
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'photo', s.photo, 'x', s.x, 'y', s.y,
            'name', coalesce(r.display_name, s.yearbook_name), 'by', b.display_name, 'at', s.created_at) order by s.photo, s.x, s.created_at)
    from private.group_photo_suggestions s
    left join public.roster r on r.id = s.roster_id
    join public.roster b on b.id = s.suggested_by
   where s.status = 'pending'), '[]'::jsonb);
end $$;

create function public.org_group_suggestion_review(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare me uuid := private.org_require('any'); s private.group_photo_suggestions;
begin
  select * into s from private.group_photo_suggestions where id = p_id and status = 'pending' for update;
  if s.id is null then raise exception 'already handled'; end if;
  if p_approve then
    -- Someone may have tagged this person meanwhile: then the first tag stays.
    if not exists (select 1 from private.group_photo_tags t where t.photo = s.photo and (t.roster_id = s.roster_id or t.yearbook_name = s.yearbook_name)) then
      insert into private.group_photo_tags (photo, x, y, roster_id, yearbook_name, tagged_by) values (s.photo, s.x, s.y, s.roster_id, s.yearbook_name, me);
    end if;
    -- Others' suggestions of the same person on the same photo are settled too.
    update private.group_photo_suggestions o set status = 'approved', reviewed_by = me, reviewed_at = now()
     where o.photo = s.photo and o.status = 'pending' and (o.roster_id = s.roster_id or o.yearbook_name = s.yearbook_name);
  else
    update private.group_photo_suggestions set status = 'declined', reviewed_by = me, reviewed_at = now() where id = p_id;
  end if;
end $$;

revoke all on function public.group_photo_suggest(text, numeric, numeric, uuid, text), public.group_photo_my_suggestions(text), public.group_photo_unsuggest(uuid),
  public.org_group_suggestions(), public.org_group_suggestion_review(uuid, boolean) from public, anon;
grant execute on function public.group_photo_suggest(text, numeric, numeric, uuid, text), public.group_photo_my_suggestions(text), public.group_photo_unsuggest(uuid),
  public.org_group_suggestions(), public.org_group_suggestion_review(uuid, boolean) to authenticated;
