-- Group dashboard: phone / WhatsApp number of the classmates in the interest clusters, for organizers and site admins only.
-- Read-only, one new function, no table or data change. The Maintenance PIN is not accepted here (it is in public site code).
-- Rollback: drop function public.org_cluster_phones();
create or replace function public.org_cluster_phones()
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if private.org_me() is null and not public.app_is_admin() then
    raise exception 'organizers and admins only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('person_id', p.id, 'phone', btrim(d.phone),
             'whatsapp', coalesce(d.whatsapp, false), 'shared', coalesce(d.show_phone, true)))
      from public.people p
      join lateral (select r.id from public.roster r
                     where r.status = 'claimed' and lower(r.claimed_email) = lower(p.email) limit 1) r on true
      join public.directory d on d.roster_id = r.id
     where not coalesce(p.is_test, false) and not coalesce(p.hidden, false)
       and coalesce(btrim(d.phone), '') <> ''), '[]'::jsonb);
end $$;
revoke all on function public.org_cluster_phones() from public, anon;
grant execute on function public.org_cluster_phones() to authenticated;
