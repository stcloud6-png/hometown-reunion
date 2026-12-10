-- 2026-12-10 (owner): Maintenance snapshot gets a July 2027 (Orlando) status block, only with the Maintenance PIN.
-- Read-only summary: attendance, Class Special Night payments, planner use, top picks per slot, shirts,
-- event details set or not, and recent July activity. Names only, never contact details.
create or replace function public.maint_jul_status(p_pin text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_pin is null or not exists (
    select 1 from private.maintenance_pin where pin_sha256 = encode(extensions.digest(p_pin, 'sha256'), 'hex')
  ) then
    raise exception 'invalid pin' using errcode = '28000';
  end if;
  return jsonb_build_object(
    'attendance', (select jsonb_build_object(
        'yes', count(*) filter (where rr.attending = 'yes'),
        'maybe', count(*) filter (where rr.attending = 'maybe'),
        'no', count(*) filter (where rr.attending = 'no'),
        'paid', count(*) filter (where rr.paid),
        'yes_names', coalesce(jsonb_agg(r.display_name order by r.display_name) filter (where rr.attending = 'yes'), '[]'::jsonb))
      from public.roster_reunion rr join public.roster r on r.id = rr.roster_id where rr.reunion = 'jul2027'),
    'planner', (select jsonb_build_object(
        'plans', count(*),
        'arrive_early', count(*) filter (where p.arrive_early),
        'planning_to_pay', count(*) filter (where p.dinner_status = 'planning'),
        'paid_waiting', count(*) filter (where p.dinner_status = 'paid' and not coalesce(p.paid_confirmed, false)),
        'paid_confirmed', count(*) filter (where p.dinner_status = 'paid' and p.paid_confirmed),
        'not_attending', count(*) filter (where p.dinner_status = 'not_attending'),
        'guests', coalesce(sum(p.guests) filter (where p.dinner_status in ('planning', 'paid')), 0),
        'shirt_use_jan', count(*) filter (where p.shirt_choice = 'use_jan'),
        'shirt_new', coalesce(sum(coalesce(p.shirt_qty, 1)) filter (where p.shirt_choice in ('reorder', 'first')), 0),
        'recent', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
            select jsonb_build_object('name', r2.display_name, 'at', p2.updated_at, 'status', p2.dinner_status, 'guests', p2.guests) x
              from public.jul_plans p2 join public.roster r2 on r2.id = p2.roster_id
             order by p2.updated_at desc nulls last limit 8) s), '[]'::jsonb))
      from public.jul_plans p),
    'top_picks', coalesce((select jsonb_agg(t order by (t->>'count')::int desc, t->>'label') from (
        select jsonb_build_object('slot', jp.slot, 'label', jp.label, 'count', count(*), 'suggested', jp.suggested_by is not null) t
          from public.jul_plans p cross join lateral jsonb_each(case when jsonb_typeof(p.pills) = 'object' then p.pills else '{}'::jsonb end) e(slot, ids)
          cross join lateral jsonb_array_elements_text(case when jsonb_typeof(e.ids) = 'array' then e.ids else '[]'::jsonb end) i(id)
          join public.jul_pills jp on jp.id::text = i.id
         group by jp.slot, jp.label, jp.suggested_by
         order by count(*) desc limit 8) q), '[]'::jsonb),
    'suggested_pills', (select count(*) from public.jul_pills where suggested_by is not null),
    'shirt_orders', (select jsonb_build_object('orders', count(*), 'shirts', coalesce(sum(qty), 0), 'paid', count(*) filter (where paid))
      from public.tshirt_orders where reunion = 'jul2027'),
    'details', (select coalesce(jsonb_agg(jsonb_build_object('label', d.label, 'time', d.time_text, 'location_set', d.location is not null) order by d.key), '[]'::jsonb)
      from private.event_details d where d.key like 'jul2027-%'),
    'activity', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'by', l.actor_name, 'action', l.action, 'name', l.target_name, 'old', l.old_value, 'new', l.new_value) order by l.id desc)
      from (select * from private.organizer_log where reunion = 'jul2027' order by id desc limit 8) l), '[]'::jsonb),
    'as_of', now()
  );
end $$;
revoke all on function public.maint_jul_status(text) from public;
grant execute on function public.maint_jul_status(text) to anon, authenticated;
