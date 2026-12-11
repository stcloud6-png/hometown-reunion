-- Rolled-back test for 20261211_memorial_pages.sql: run AFTER the migration text in the SAME request;
-- the final RAISE aborts the whole transaction, so nothing stays in the live database.
do $t$
declare
  e_top text; e_media text; e_org text; e_plain text; k text; r jsonb; out text := ''; id_t uuid; id_p uuid; id_p2 uuid; n int; err text;
begin
  select lower(x.claimed_email) into e_top from private.organizers o join public.roster x on x.id = o.roster_id where o.top_level and x.status = 'claimed' and x.claimed_email is not null limit 1;
  select lower(x.claimed_email) into e_media from private.organizers o join public.roster x on x.id = o.roster_id where o.role_title ilike 'media%' and not o.top_level and x.status = 'claimed' and x.claimed_email is not null limit 1;
  select lower(x.claimed_email) into e_org from private.organizers o join public.roster x on x.id = o.roster_id where not o.top_level and coalesce(o.role_title, '') not ilike 'media%' and x.status = 'claimed' and x.claimed_email is not null limit 1;
  select lower(x.claimed_email) into e_plain from public.roster x where x.status = 'claimed' and x.claimed_email is not null and not exists (select 1 from private.organizers o where o.roster_id = x.id) limit 1;
  select key into k from private.memorial_people() order by key limit 1;
  out := out || format('people: top=%s media=%s org=%s plain=%s key=%s | ', e_top is not null, e_media is not null, e_org is not null, e_plain is not null, k is not null);

  -- visitor
  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  r := public.memorial_page(k);
  out := out || format('anon page ok=%s photos=%s tributes=%s can_write=%s | ', r is not null, jsonb_array_length(r->'photos'), jsonb_array_length(r->'tributes'), r->>'can_write');
  begin perform public.memorial_tribute_save(k, 'x'); out := out || 'ANON POSTED (BAD) | '; exception when others then out := out || 'anon post refused | '; end;
  r := public.memorial_page('yb:nobody-here'); out := out || format('unknown key null=%s | ', r is null);
  execute 'reset role';

  -- plain classmate posts
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_plain, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
  execute 'set local role authenticated';
  id_t := public.memorial_tribute_save(k, '  Test words  ');
  r := public.memorial_page(k);
  out := out || format('plain sees own pending=%s can_write=%s | ', (select count(*) from jsonb_array_elements(r->'tributes') x where x->>'mine' = 'true' and x->>'status' = 'pending'), r->>'can_write');
  begin perform public.org_memorial_bio_set(k, 'hack'); out := out || 'PLAIN EDITED BIO (BAD) | '; exception when others then out := out || 'plain bio refused | '; end;
  begin perform public.org_memorial_tribute_review(id_t, 'approved'); out := out || 'PLAIN APPROVED (BAD) | '; exception when others then out := out || 'plain approve refused | '; end;
  begin perform public.memorial_tribute_save(k, repeat('a', 1501)); out := out || 'LONG OK (BAD) | '; exception when others then out := out || 'too long refused | '; end;
  execute 'reset role';

  -- visitor doesn't see the pending post
  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  r := public.memorial_page(k); out := out || format('anon sees pending=%s | ', (select count(*) from jsonb_array_elements(r->'tributes') x where x->>'status' = 'pending'));
  execute 'reset role';

  -- ordinary organizer: sees queue, approves post, writes bio, photo waits
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_org, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
  execute 'set local role authenticated';
  r := public.org_memorial_me(); out := out || format('org me pending_tributes>=1 %s can_approve=%s | ', (r->>'pending_tributes')::int >= 1, r->>'can_approve');
  r := public.org_memorial_queue(); out := out || format('queue has post=%s | ', exists (select 1 from jsonb_array_elements(r->'tributes') x where (x->>'id')::uuid = id_t));
  perform public.org_memorial_tribute_review(id_t, 'approved');
  perform public.org_memorial_bio_set(k, 'Life story test', 'https://example.org/obit');
  begin perform public.org_memorial_bio_set(k, 'x', 'javascript:alert(1)'); out := out || 'BAD LINK OK (BAD) | '; exception when others then out := out || 'bad link refused | '; end;
  id_p := public.org_memorial_photo_add(k, 'uploads/memorial/test-a.jpg', 'Caption');
  begin perform public.org_memorial_photo_review(id_p, true); out := out || 'ORG SELF-APPROVED (BAD) | '; exception when others then out := out || 'org photo approve refused | '; end;
  out := out || format('readable_by_org=%s | ', public.missing_photo_approved('uploads/memorial/test-a.jpg'));
  begin perform public.org_memorial_photo_add(k, '../etc/passwd', null); out := out || 'BAD PATH OK (BAD) | '; exception when others then out := out || 'bad path refused | '; end;
  execute 'reset role';
  out := out || format('org photo status=%s | ', (select status from private.memorial_photos where id = id_p));

  -- visitor: approved post + bio visible; pending photo hidden and unreadable
  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  r := public.memorial_page(k);
  out := out || format('anon: bio=%s link=%s approved posts>=1 %s photos=%s photo readable=%s | ', r->>'bio' = 'Life story test', r->>'bio_link' is not null,
    (select count(*) from jsonb_array_elements(r->'tributes') x where x->>'status' = 'approved') >= 1, jsonb_array_length(r->'photos'), public.missing_photo_approved('uploads/memorial/test-a.jpg'));
  begin perform public.org_memorial_queue(); out := out || 'ANON QUEUE (BAD) | '; exception when others then out := out || 'anon queue refused | '; end;
  select count(*) into n from public.memorial_page_counts() c where c.key = k and c.has_bio; out := out || format('counts has_bio=%s | ', n = 1);
  execute 'reset role';

  -- Media (or top level) approves the photo, adds one that goes live at once
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', coalesce(e_media, e_top), 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
  execute 'set local role authenticated';
  perform public.org_memorial_photo_review(id_p, true);
  id_p2 := public.org_memorial_photo_add(k, 'uploads/memorial/test-b.jpg', null);
  execute 'reset role';
  out := out || format('media: approved=%s own live=%s | ', (select status from private.memorial_photos where id = id_p), (select status from private.memorial_photos where id = id_p2));

  perform set_config('request.jwt.claims', '{}', true); execute 'set local role anon';
  r := public.memorial_page(k); out := out || format('anon photos now=%s readable=%s | ', jsonb_array_length(r->'photos'), public.missing_photo_approved('uploads/memorial/test-a.jpg'));
  execute 'reset role';

  -- author edits → back to pending; withdraws
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', e_plain, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'otp')))::text, true);
  execute 'set local role authenticated';
  perform public.memorial_tribute_save(k, 'Edited words', id_t);
  execute 'reset role';
  out := out || format('edit -> %s | ', (select status from private.memorial_tributes where id = id_t));
  execute 'set local role authenticated';
  perform public.memorial_tribute_withdraw(id_t);
  execute 'reset role';
  out := out || format('withdrawn gone=%s | ', not exists (select 1 from private.memorial_tributes where id = id_t));

  out := out || format('log rows=%s', (select count(*) from private.organizer_log where action = 'memorial' and at >= now()));
  raise exception 'ROLLED-BACK TEST RESULTS: %', out;
end $t$;
