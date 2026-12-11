-- Directory messaging (2026-12-11): "Let's email" / "Let's WhatsApp" for organizers and event leads.
-- The site never sends anything itself: it opens the sender's own email app (BCC) or WhatsApp chats.
-- Organizers: every classmate with an email / a WhatsApp number on file, hidden phones included (owner decision).
-- Event leads: only classmates who picked one of their events, and only details those classmates share.
-- Additive: new functions only.

create or replace function public.dir_message_list()
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare me uuid := private.jul_me(); org boolean; my_email text := public.app_current_email(); led text[];
begin
  if me is null then raise exception 'claimed name required'; end if;
  org := private.org_me() is not null;
  select coalesce(array_agg(l.activity_id), '{}') into led from public.cluster_leads l
   where lower(l.lead_email) = my_email and coalesce(btrim(l.lead_name), '') <> '';
  if not org and cardinality(led) = 0 then raise exception 'organizers and event leads only'; end if;
  return jsonb_build_object(
    'role', case when org then 'organizer' else 'lead' end,
    'my_events', coalesce((select jsonb_agg(jsonb_build_object('activity_id', l.activity_id, 'chat_link', nullif(btrim(coalesce(l.chat_link, '')), '')) order by l.created_at)
                  from public.cluster_leads l where l.activity_id = any(led)), '[]'::jsonb),
    -- Event WhatsApp group links: organizers see every event's, leads their own.
    'chat_links', coalesce((select jsonb_object_agg(l.activity_id, btrim(l.chat_link)) from public.cluster_leads l
                  where coalesce(btrim(l.chat_link), '') <> '' and (org or l.activity_id = any(led))), '{}'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('roster_id', x.id, 'name', x.display_name, 'email', x.email, 'whatsapp', x.wa, 'events', x.events) order by lower(x.display_name))
        from (
          select r.id, r.display_name,
                 nullif(btrim(coalesce(d.email, '')), '') as email,
                 case when coalesce(d.whatsapp, false) and (org or coalesce(d.show_phone, true)) then nullif(btrim(coalesce(d.phone, '')), '') end as wa,
                 coalesce((select jsonb_agg(distinct i order by i) from public.people p, jsonb_array_elements_text(case when jsonb_typeof(p.interests) = 'array' then p.interests else '[]'::jsonb end) i
                            where lower(coalesce(p.email, '')) = lower(r.claimed_email) and not coalesce(p.is_test, false) and not coalesce(p.hidden, false)), '[]'::jsonb) as events
            from public.roster r left join public.directory d on d.roster_id = r.id
           where private.dir_active(r) and r.id <> me
        ) x
       where (x.email is not null or x.wa is not null)
         and (org or exists (select 1 from jsonb_array_elements_text(x.events) e where e = any(led)))), '[]'::jsonb));
end $function$;

-- Notes in the organizer History that someone sent a message (counts only; no addresses, numbers or text).
create or replace function public.dir_message_log(p_channel text, p_count int, p_topic text)
 returns void language plpgsql security definer set search_path to '' as $function$
declare me uuid := private.jul_me(); org boolean;
begin
  if me is null then raise exception 'claimed name required'; end if;
  org := private.org_me() is not null;
  if not org and not exists (select 1 from public.cluster_leads l where lower(l.lead_email) = public.app_current_email() and coalesce(btrim(l.lead_name), '') <> '') then
    raise exception 'organizers and event leads only';
  end if;
  if p_channel not in ('email','whatsapp') then raise exception 'unknown channel'; end if;
  if p_count is null or p_count not between 1 and 500 then raise exception 'bad count'; end if;
  perform private.org_log(me, 'message', null, null, null, null,
    format('%s %s classmate%s', case when p_channel = 'email' then 'emailed' else 'WhatsApped' end, p_count, case when p_count = 1 then '' else 's' end),
    jsonb_build_object('channel', p_channel, 'count', p_count, 'topic', left(coalesce(p_topic, ''), 80), 'as', case when org then 'organizer' else 'lead' end));
end $function$;

revoke all on function public.dir_message_list() from public, anon;
revoke all on function public.dir_message_log(text, int, text) from public, anon;
grant execute on function public.dir_message_list() to authenticated;
grant execute on function public.dir_message_log(text, int, text) to authenticated;
