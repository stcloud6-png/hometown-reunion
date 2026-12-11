-- Rolled-back test for 20261211_event_pages.sql: run AFTER the migration text in the SAME request;
-- the final RAISE aborts the whole transaction, so nothing stays in the live database.
do $t$
declare
  e_org text; e_lead text; e_pick text; e_pick_napoli text; e_nopick text; r jsonb; out text := ''; rid_pick uuid; n int;
  function_claims text;
begin
  select lower(x.claimed_email) into e_org from private.organizers o join public.roster x on x.id = o.roster_id where x.status = 'claimed' and x.claimed_email is not null limit 1;
  select lower(l.lead_email) into e_lead from public.cluster_leads l join public.roster x on lower(x.claimed_email) = lower(l.lead_email) and x.status = 'claimed'
   where l.activity_id = 'coronado' and not exists (select 1 from private.organizers o where o.roster_id = x.id) limit 1;
  select lower(r2.claimed_email), r2.id into e_pick, rid_pick from private.event_people('coronado') e join public.roster r2 on r2.id = e.roster_id
   where lower(r2.claimed_email) <> coalesce(e_lead, '') and not exists (select 1 from private.organizers o where o.roster_id = r2.id) limit 1;
  select lower(r2.claimed_email) into e_pick_napoli from private.event_people('napoli') e join public.roster r2 on r2.id = e.roster_id
   where lower(r2.claimed_email) <> (select lower(lead_email) from public.cluster_leads where activity_id = 'napoli') limit 1;
  select lower(x.claimed_email) into e_nopick from public.roster x where x.status = 'claimed' and x.claimed_email is not null
   and not exists (select 1 from private.event_people('coronado') e where e.roster_id = x.id)
   and not exists (select 1 from private.organizers o where o.roster_id = x.id)
   and not exists (select 1 from public.cluster_leads l where lower(l.lead_email) = lower(x.claimed_email)) limit 1;
  out := format('people: org=%s lead=%s picker=%s napoli_picker=%s nonpicker=%s | ', e_org is not null, e_lead is not null, e_pick is not null, e_pick_napoli is not null, e_nopick is not null);

  -- visitor
  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  begin perform public.event_page('coronado'); out := out || 'ANON PAGE (BAD) | '; exception when others then out := out || 'anon refused | '; end;
  execute 'reset role';

  -- classmate who didn't pick it
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_nopick, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
  execute 'set local role authenticated';
  begin perform public.event_page('coronado'); out := out || 'NONPICKER PAGE (BAD) | '; exception when others then out := out || 'non-picker refused | '; end;
  begin perform public.event_set_rsvp('coronado', 'going', 0); out := out || 'NONPICKER RSVP (BAD) | '; exception when others then out := out || 'non-picker rsvp refused | '; end;
  begin perform public.org_lead_progress(); out := out || 'PLAIN PROGRESS (BAD) | '; exception when others then out := out || 'plain progress refused | '; end;
  execute 'reset role';

  -- classmate who picked Coronado
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_pick, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
  execute 'set local role authenticated';
  r := public.event_page('coronado');
  out := out || format('picker: role=%s members=%s names_visible=%s contacts_hidden=%s others_group_hidden=%s | ', r->>'role', jsonb_array_length(r->'members'),
    (select bool_and(x->>'name' is not null) from jsonb_array_elements(r->'members') x),
    (select bool_and(x->>'email' is null and x->>'whatsapp' is null and x->>'roster_id' is null) from jsonb_array_elements(r->'members') x),
    (select bool_and(x->>'group_status' is null) from jsonb_array_elements(r->'members') x));
  perform public.event_set_rsvp('coronado', 'going', 1);
  perform public.event_set_group('coronado', 'joined');
  begin perform public.event_set_rsvp('coronado', 'yes', 0); out := out || 'BAD RSVP OK (BAD) | '; exception when others then out := out || 'bad rsvp refused | '; end;
  begin perform public.event_set_rsvp('coronado', 'going', 9); out := out || '9 GUESTS OK (BAD) | '; exception when others then out := out || 'too many guests refused | '; end;
  r := public.event_page('coronado');
  out := out || format('after rsvp: me=%s/%s/%s going=%s guests=%s joined=%s | ', r->'me'->>'rsvp', r->'me'->>'guests', r->'me'->>'group_status',
    r->'counts'->>'going', r->'counts'->>'guests', r->'counts'->>'joined');
  begin perform public.event_member_nudged('coronado', rid_pick); out := out || 'PICKER NUDGE (BAD) | '; exception when others then out := out || 'picker nudge refused | '; end;
  execute 'reset role';

  -- Napoli picker: sign-in reminder until answered
  if e_pick_napoli is not null then
    perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_pick_napoli, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
    execute 'set local role authenticated';
    r := public.event_prompt_due(); out := out || format('napoli prompt due=%s link=%s | ', r->>'activity_id', r->>'chat_link' is not null);
    perform public.event_remind_later('napoli', 3);
    r := public.event_prompt_due(); out := out || format('after Later: napoli due=%s | ', coalesce(r->>'activity_id', 'none') = 'napoli');
    perform public.event_set_group('napoli', 'no_whatsapp');
    r := public.event_prompt_due(); out := out || format('after answer: napoli due=%s | ', coalesce(r->>'activity_id', 'none') = 'napoli');
    execute 'reset role';
  end if;

  -- lead of Coronado
  if e_lead is not null then
    perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_lead, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
    execute 'set local role authenticated';
    r := public.event_page('coronado');
    out := out || format('lead: role=%s sees group status=%s sees ids=%s | ', r->>'role',
      exists (select 1 from jsonb_array_elements(r->'members') x where x->>'group_status' = 'joined'),
      (select bool_and(x->>'roster_id' is not null or x->>'name' is not null) from jsonb_array_elements(r->'members') x));
    perform public.event_member_nudged('coronado', rid_pick);
    r := public.event_page('coronado');
    out := out || format('nudge recorded=%s | ', exists (select 1 from jsonb_array_elements(r->'members') x where x->>'nudged_at' is not null));
    begin perform public.org_lead_progress(); out := out || 'LEAD PROGRESS (BAD) | '; exception when others then out := out || 'lead (non-organizer) progress refused | '; end;
    execute 'reset role';
  end if;

  -- organizer
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_org, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
  execute 'set local role authenticated';
  r := public.org_lead_progress();
  out := out || format('org progress: leads=%s coronado step=%s days=%s level=%s going=%s joined=%s; napoli step=%s level=%s | ',
    jsonb_array_length(r->'leads'),
    (select x->'stage'->>'step' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'coronado'),
    (select x->'stage'->>'days' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'coronado'),
    (select x->'stage'->>'level' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'coronado'),
    (select x->>'going' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'coronado'),
    (select x->>'joined' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'coronado'),
    (select x->'stage'->>'step' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'napoli'),
    (select x->'stage'->>'level' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'napoli'));
  perform public.org_lead_nudged('coronado', 'plan');
  begin perform public.org_lead_nudged('coronado', 'xyz'); out := out || 'BAD STEP OK (BAD) | '; exception when others then out := out || 'bad step refused | '; end;
  r := public.org_lead_progress();
  out := out || format('last nudge recorded=%s | ', (select x->'last_nudge'->>'step' from jsonb_array_elements(r->'leads') x where x->>'activity_id' = 'coronado'));
  r := public.event_page('coronado'); out := out || format('organizer page role=%s | ', r->>'role');
  execute 'reset role';

  out := out || format('log rows=%s', (select count(*) from private.organizer_log where action = 'lead_nudge' and at >= now()));
  raise exception 'ROLLED-BACK TEST RESULTS: %', out;
end $t$;
