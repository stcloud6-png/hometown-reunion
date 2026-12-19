-- 2026-12-18: names on class photos also say when a classmate is In Memory (owner). Same access rules; one extra field.
-- Rollback: re-create group_photo_tags(text) from 20261218_group_photo_tags.sql.
create or replace function public.group_photo_tags(p_photo text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if private.media_viewer() is null then raise exception 'sign-in required'; end if;
  return jsonb_build_object('can_tag', private.org_me() is not null, 'tags', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'x', t.x, 'y', t.y,
             'name', coalesce(r.display_name, t.yearbook_name, 'Guest'),
             'guest', t.roster_id is null and t.yearbook_name is null,
             'rip', coalesce(r.status = 'memorial', false) or coalesce('RIP' = any(y.categories), false)) order by t.x, t.y)
      from private.group_photo_tags t
      left join public.roster r on r.id = t.roster_id
      left join public.yearbook_names y on y.name = coalesce(t.yearbook_name, case when r.yearbook_confirmed then r.yearbook_name end)
     where t.photo = p_photo), '[]'::jsonb));
end $$;
