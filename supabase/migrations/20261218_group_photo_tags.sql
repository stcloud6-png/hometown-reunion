-- 2026-12-18: names on the reunion class photos (owner). Organizers tag; signed-in classmates see; guests are just "Guest".
-- Additive: one private table and three functions. People place every tag: no face recognition.
-- Rollback: drop function public.org_group_tag_delete(uuid), public.org_group_tag_save(text,numeric,numeric,uuid,text), public.group_photo_tags(text);
--           drop table private.group_photo_tags;
create table private.group_photo_tags (
  id uuid primary key default gen_random_uuid(),
  photo text not null check (photo ~ '^groups/[0-9]{4}-[0-9a-f]{16}\.jpg$'),
  x numeric(5,2) not null check (x between 0 and 100),   -- % from the left
  y numeric(5,2) not null check (y between 0 and 100),   -- % from the top
  roster_id uuid references public.roster(id) on delete cascade,
  yearbook_name text references public.yearbook_names(name) on update cascade on delete cascade,
  tagged_by uuid references public.roster(id) on delete set null,
  created_at timestamptz not null default now(),
  check (roster_id is null or yearbook_name is null)     -- both empty = guest
);
create unique index group_photo_tags_roster on private.group_photo_tags (photo, roster_id) where roster_id is not null;
create unique index group_photo_tags_yearbook on private.group_photo_tags (photo, yearbook_name) where yearbook_name is not null;
create index group_photo_tags_photo on private.group_photo_tags (photo);
alter table private.group_photo_tags enable row level security;
revoke all on private.group_photo_tags from public, anon, authenticated;

create function public.group_photo_tags(p_photo text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if private.media_viewer() is null then raise exception 'sign-in required'; end if;
  return jsonb_build_object('can_tag', private.org_me() is not null, 'tags', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'x', t.x, 'y', t.y,
             'name', coalesce(r.display_name, t.yearbook_name, 'Guest'),
             'guest', t.roster_id is null and t.yearbook_name is null) order by t.x, t.y)
      from private.group_photo_tags t left join public.roster r on r.id = t.roster_id where t.photo = p_photo), '[]'::jsonb));
end $$;

create function public.org_group_tag_save(p_photo text, p_x numeric, p_y numeric, p_roster_id uuid, p_yearbook_name text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare me uuid := private.org_require('any'); v uuid;
begin
  if (select count(*) from private.group_photo_tags where photo = p_photo) >= 600 then raise exception 'too many tags'; end if;
  insert into private.group_photo_tags (photo, x, y, roster_id, yearbook_name, tagged_by)
  values (p_photo, round(p_x, 2), round(p_y, 2), p_roster_id, case when p_roster_id is null then p_yearbook_name end, me) returning id into v;
  return v;
exception when unique_violation then raise exception 'already tagged';
end $$;

create function public.org_group_tag_delete(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform private.org_require('any');
  delete from private.group_photo_tags where id = p_id;
end $$;

revoke all on function public.group_photo_tags(text), public.org_group_tag_save(text, numeric, numeric, uuid, text), public.org_group_tag_delete(uuid) from public, anon;
grant execute on function public.group_photo_tags(text), public.org_group_tag_save(text, numeric, numeric, uuid, text), public.org_group_tag_delete(uuid) to authenticated;
