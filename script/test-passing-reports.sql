-- Rolled-back test for 20261211_passing_reports.sql: run AFTER the migration text in the SAME request;
-- the final RAISE aborts the whole transaction, so nothing stays in the live database.
do $t$
declare
  e_rip text; e_norip text; e_plain text; yb_alive text; yb_rip text; r jsonb; out text := ''; id1 uuid; id2 uuid; n int;
  claims_plain text; claims_rip text; claims_norip text;
begin
  select lower(x.claimed_email) into e_rip from private.organizers o join public.roster x on x.id = o.roster_id where o.can_rip and x.status = 'claimed' and x.claimed_email is not null limit 1;
  select lower(x.claimed_email) into e_norip from private.organizers o join public.roster x on x.id = o.roster_id where not o.can_rip and x.status = 'claimed' and x.claimed_email is not null limit 1;
  select lower(x.claimed_email) into e_plain from public.roster x where x.status = 'claimed' and x.claimed_email is not null and not exists (select 1 from private.organizers o where o.roster_id = x.id) limit 1;
  select y.name into yb_alive from public.yearbook_names y where y.page is not null and not ('RIP' = any(y.categories))
     and not exists (select 1 from public.roster r where r.yearbook_name = y.name and r.yearbook_confirmed) order by y.id limit 1;
  select y.name into yb_rip from public.yearbook_names y where y.page is not null and 'RIP' = any(y.categories) limit 1;
  out := format('people: rip=%s norip=%s plain=%s alive=%s ripname=%s | ', e_rip is not null, e_norip is not null, e_plain is not null, yb_alive is not null, yb_rip is not null);
  claims_plain := jsonb_build_object('sub', gen_random_uuid(), 'email', e_plain, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text;
  claims_rip := jsonb_build_object('sub', gen_random_uuid(), 'email', e_rip, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text;
  claims_norip := jsonb_build_object('sub', gen_random_uuid(), 'email', coalesce(e_norip, e_rip), 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text;

  -- visitor
  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  begin perform public.passing_report_submit(null, yb_alive, null, 2020, null, null, null, null, false); out := out || 'ANON SUBMIT (BAD) | '; exception when others then out := out || 'anon submit refused | '; end;
  execute 'reset role';

  -- classmate reports
  perform set_config('request.jwt.claims', claims_plain, true); execute 'set local role authenticated';
  select count(*) into n from public.passing_report_search(left(yb_alive, 4)); out := out || format('search hits=%s | ', n > 0);
  id1 := public.passing_report_submit(null, yb_alive, null, 2020, null, 'Heard from family', 'https://example.org/obit', 'Test note', true);
  begin perform public.passing_report_submit(null, yb_alive, null, null, null, null, null, null, false); out := out || 'DUPLICATE OK (BAD) | '; exception when others then out := out || 'duplicate refused | '; end;
  begin perform public.passing_report_submit(null, yb_rip, null, null, null, null, null, null, false); out := out || 'ALREADY RIP OK (BAD) | '; exception when others then out := out || 'already-RIP refused | '; end;
  begin perform public.passing_report_submit(null, null, 'Typed Name', null, null, null, 'javascript:x', null, false); out := out || 'BAD LINK OK (BAD) | '; exception when others then out := out || 'bad link refused | '; end;
  begin perform public.passing_report_submit(null, null, 'Typed Name', null, (current_date + 3), null, null, null, false); out := out || 'FUTURE OK (BAD) | '; exception when others then out := out || 'future date refused | '; end;
  id2 := public.passing_report_submit(null, null, 'Typed Test Name', null, null, null, null, null, false);
  r := public.passing_report_mine(); out := out || format('mine=%s new=%s | ', jsonb_array_length(r), (select count(*) from jsonb_array_elements(r) x where x->>'status' = 'new'));
  begin perform public.org_passing_reports(); out := out || 'PLAIN SAW QUEUE (BAD) | '; exception when others then out := out || 'plain queue refused | '; end;
  begin perform public.org_passing_review(id1, 'confirm'); out := out || 'PLAIN CONFIRMED (BAD) | '; exception when others then out := out || 'plain review refused | '; end;
  execute 'reset role';

  -- nothing public changed yet
  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  select count(*) into n from public.memorial_list() m where m.key = 'yb:' || yb_alive; out := out || format('public before confirm=%s | ', n);
  execute 'reset role';

  -- organizer without RIP permission
  perform set_config('request.jwt.claims', claims_norip, true); execute 'set local role authenticated';
  r := public.org_passing_reports();
  out := out || format('org sees open>=2 %s can_confirm=%s reporter_email shown=%s typed linked=%s | ', (r->>'open')::int >= 2, r->>'can_confirm',
    exists (select 1 from jsonb_array_elements(r->'reports') x where (x->>'id')::uuid = id1 and x->>'reporter_email' is not null),
    (select x->>'linked' from jsonb_array_elements(r->'reports') x where (x->>'id')::uuid = id2));
  if e_norip is not null then
    begin perform public.org_passing_review(id1, 'confirm'); out := out || 'NORIP CONFIRMED (BAD) | '; exception when others then out := out || 'no-RIP confirm refused | '; end;
  end if;
  perform public.org_passing_review(id2, 'not_correct', 'Spoke with them, all well');
  execute 'reset role';

  -- organizer with RIP permission confirms
  perform set_config('request.jwt.claims', claims_rip, true); execute 'set local role authenticated';
  perform public.org_passing_review(id1, 'unconfirmed', 'Checking with family');
  begin perform public.org_passing_review(id2, 'confirm'); out := out || 'TYPED CONFIRM WITHOUT PICK (BAD) | '; exception when others then out := out || 'typed confirm needs pick | '; end;
  perform public.org_passing_review(id1, 'confirm', 'Confirmed by obituary');
  execute 'reset role';
  out := out || format('after confirm: rip=%s year=%s status=%s unseen=%s | ', private.passing_is_rip(null, yb_alive),
    (select died_year from private.memorials where key = 'yb:' || yb_alive), (select status from private.passing_reports where id = id1),
    not (select reporter_seen from private.passing_reports where id = id1));

  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  select count(*) into n from public.memorial_list() m where m.key = 'yb:' || yb_alive and m.died_year = 2020; out := out || format('public after confirm=%s | ', n);
  execute 'reset role';

  -- reporter sees outcomes, then clears the notice
  perform set_config('request.jwt.claims', claims_plain, true); execute 'set local role authenticated';
  r := public.passing_report_mine();
  out := out || format('mine: confirmed=%s not_correct=%s unseen=%s note=%s | ',
    (select count(*) from jsonb_array_elements(r) x where x->>'status' = 'confirmed'), (select count(*) from jsonb_array_elements(r) x where x->>'status' = 'not_correct'),
    (select count(*) from jsonb_array_elements(r) x where (x->>'unseen')::boolean), (select x->>'org_note' from jsonb_array_elements(r) x where x->>'status' = 'not_correct'));
  perform public.passing_report_seen();
  r := public.passing_report_mine(); out := out || format('after seen unseen=%s | ', (select count(*) from jsonb_array_elements(r) x where (x->>'unseen')::boolean));
  execute 'reset role';

  out := out || format('log: passing=%s rip=%s memorial=%s', (select count(*) from private.organizer_log where action = 'passing_report' and at >= now()),
    (select count(*) from private.organizer_log where action = 'rip' and at >= now()), (select count(*) from private.organizer_log where action = 'memorial' and at >= now()));
  raise exception 'ROLLED-BACK TEST RESULTS: %', out;
end $t$;
