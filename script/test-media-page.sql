-- Rolled-back test for 20261215_media_page.sql (run with the migration; nothing persists).
do $t$
declare r text := ''; a_email text; b_email text; org_email text; sa uuid := gen_random_uuid(); sb uuid := gen_random_uuid();
  vid uuid; pho uuid; alb uuid; oi uuid; j jsonb;
begin
  select lower(x.claimed_email) into a_email from public.roster x where x.status = 'claimed' and x.claimed_email is not null
     and not exists (select 1 from private.organizers o where o.roster_id = x.id) order by x.id limit 1;
  select lower(x.claimed_email) into b_email from public.roster x where x.status = 'claimed' and x.claimed_email is not null
     and not exists (select 1 from private.organizers o where o.roster_id = x.id) order by x.id offset 1 limit 1;
  select lower(x.claimed_email) into org_email from private.organizers o join public.roster x on x.id = o.roster_id where o.top_level and x.claimed_email is not null limit 1;
  insert into storage.objects (bucket_id, name, owner_id) values ('missing-photos', 'uploads/media/test-a.jpg', sa::text), ('missing-photos', 'uploads/media/test-org.jpg', 'x');

  set local role anon; perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin j := public.media_list(); r := r || ' anon_list=ALLOWED'; exception when others then r := r || ' anon_list=refused'; end;
  r := r || ' anon_path_ok=' || public.missing_photo_approved('uploads/media/test-a.jpg');
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'email', a_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  j := public.media_list(); r := r || ' a_list=' || (j is not null) || ' a_can_approve=' || (j->>'can_approve');
  begin perform public.media_submit('video', null, 'https://evil.example.com/x', null, null, null, null); r := r || ' bad_url=ALLOWED'; exception when others then r := r || ' bad_url=refused'; end;
  vid := public.media_submit('video', null, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', null, 'Senior skip day', '1987', 'Demo people');
  begin perform public.media_submit('photo', 'uploads/media/test-org.jpg', null, null, null, null, null); r := r || ' others_file=ALLOWED'; exception when others then r := r || ' others_file=refused'; end;
  pho := public.media_submit('photo', 'uploads/media/test-a.jpg', null, null, 'Homecoming', '1986', null);
  r := r || ' a_sees_own=' || (select count(*) from jsonb_array_elements(public.media_list()->'items') x where (x->>'mine')::boolean and (x->>'pending')::boolean);
  begin perform public.org_media_review(vid, true); r := r || ' a_approve=ALLOWED'; exception when others then r := r || ' a_approve=refused'; end;
  begin perform public.org_media_album_save(null, 'Test album'); r := r || ' a_album=ALLOWED'; exception when others then r := r || ' a_album=refused'; end;
  reset role;
  r := r || ' status=' || (select string_agg(status, '/' order by kind) from private.media_items where id in (vid, pho));

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sb, 'email', b_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  r := r || ' b_sees_before=' || jsonb_array_length(public.media_list()->'items');
  r := r || ' b_path_before=' || public.missing_photo_approved('uploads/media/test-a.jpg');
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', org_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  r := r || ' org_waiting=' || public.org_media_waiting();
  r := r || ' org_sees_sender=' || (select count(*) from jsonb_array_elements(public.media_list()->'items') x where x->>'added_by' is not null);
  alb := public.org_media_album_save(null, 'Senior year', 'Fun from 1986-87', 1);
  perform public.org_media_review(pho, true);
  perform public.org_media_edit(pho, alb, 'Homecoming 1986', '1986', 'Demo people');
  oi := public.media_submit('video', null, 'https://vimeo.com/123456', alb, 'Organizer clip', null, null);
  reset role;
  r := r || ' org_item=' || (select status from private.media_items where id = oi);

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sb, 'email', b_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  r := r || ' b_sees_after=' || jsonb_array_length(public.media_list()->'items');
  r := r || ' b_path_after=' || public.missing_photo_approved('uploads/media/test-a.jpg');
  r := r || ' b_albums=' || jsonb_array_length(public.media_list()->'albums');
  reset role;
  set local role anon; perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  r := r || ' anon_path_after=' || public.missing_photo_approved('uploads/media/test-a.jpg');
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sa, 'email', a_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  perform public.media_withdraw(pho);
  perform public.media_withdraw(vid);
  reset role;
  r := r || ' withdraw_approved_kept=' || (select count(*) from private.media_items where id = pho);
  r := r || ' withdraw_pending_gone=' || (1 - (select count(*) from private.media_items where id = vid));

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', org_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  perform public.org_media_album_save(alb, null, null, 0, true);
  reset role;
  r := r || ' album_deleted_items_kept=' || (select count(*) from private.media_items where id in (pho, oi) and album_id is null);
  r := r || ' log_rows=' || (select count(*) from private.organizer_log where action = 'media' and at > now() - interval '1 minute');
  raise exception 'ROLLED-BACK TEST RESULTS: %', r;
end $t$;
