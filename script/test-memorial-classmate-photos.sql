-- Rolled-back test for 20261215_memorial_classmate_photos.sql (run with the migration; nothing persists).
do $t$
declare r text := ''; cm_email text; cm_id uuid; sub uuid := gen_random_uuid(); org_email text; v uuid; j jsonb; i int; k text := 'yb:Sandi Rogers'; base int;
begin
  select lower(x.claimed_email), x.id into cm_email, cm_id from public.roster x
   where x.status = 'claimed' and x.claimed_email is not null and not exists (select 1 from private.organizers o where o.roster_id = x.id) limit 1;
  select lower(x.claimed_email) into org_email from private.organizers o join public.roster x on x.id = o.roster_id
   where o.top_level and x.claimed_email is not null limit 1;
  base := jsonb_array_length(public.memorial_page(k)->'photos');
  for i in 1..11 loop
    insert into storage.objects (bucket_id, name, owner_id) values ('missing-photos', 'uploads/memorial/test-' || i || '.jpg', sub::text);
  end loop;
  insert into storage.objects (bucket_id, name, owner_id) values ('missing-photos', 'uploads/memorial/someone-else.jpg', gen_random_uuid()::text);

  set local role anon; perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.memorial_photo_submit(k, 'uploads/memorial/test-1.jpg', null); r := r || ' anon_submit=ALLOWED'; exception when others then r := r || ' anon_submit=refused'; end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sub, 'email', cm_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  begin perform public.memorial_photo_submit(k, 'uploads/memorial/someone-else.jpg', null); r := r || ' others_file=ALLOWED'; exception when others then r := r || ' others_file=refused'; end;
  begin perform public.memorial_photo_submit(k, 'uploads/memorial/test-1.jpg', repeat('x', 201)); r := r || ' long_caption=ALLOWED'; exception when others then r := r || ' long_caption=refused'; end;
  v := public.memorial_photo_submit(k, 'uploads/memorial/test-1.jpg', 'From Jane, a cousin');
  j := public.memorial_page(k);
  r := r || ' own_sees=' || (select count(*) from jsonb_array_elements(j->'photos') x where (x->>'mine')::boolean and (x->>'pending')::boolean);
  r := r || ' sent_by_hidden=' || (select count(*) from jsonb_array_elements(j->'photos') x where x->>'sent_by' is null);
  for i in 2..10 loop perform public.memorial_photo_submit(k, 'uploads/memorial/test-' || i || '.jpg', null); end loop;
  begin perform public.memorial_photo_submit(k, 'uploads/memorial/test-11.jpg', null); r := r || ' eleventh=ALLOWED'; exception when others then r := r || ' eleventh=refused'; end;
  begin perform public.org_memorial_photo_review(v, true); r := r || ' classmate_approve=ALLOWED'; exception when others then r := r || ' classmate_approve=refused'; end;
  reset role;

  r := r || ' status=' || (select status || '/' || from_classmate from private.memorial_photos where id = v);
  set local role anon; perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  r := r || ' anon_before=' || (jsonb_array_length(public.memorial_page(k)->'photos') - base);
  r := r || ' public_pages_before=' || (select jsonb_array_length(x->'photos') from jsonb_array_elements(public.memorial_public_pages()) x where x->>'key' = k);
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', org_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  r := r || ' org_sees_sender=' || (select count(*) from jsonb_array_elements(public.memorial_page(k)->'photos') x where x->>'sent_by' is not null);
  perform public.org_memorial_photo_review(v, true);
  reset role;
  set local role anon; perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  r := r || ' anon_after=' || (jsonb_array_length(public.memorial_page(k)->'photos') - base);
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sub, 'email', cm_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  perform public.memorial_photo_withdraw(v);
  r := r || ' withdraw_approved_kept=' || (select count(*) from private.memorial_photos where id = v);
  perform public.memorial_photo_withdraw((select id from private.memorial_photos where path = 'uploads/memorial/test-2.jpg'));
  r := r || ' withdraw_pending_gone=' || (1 - (select count(*) from private.memorial_photos where path = 'uploads/memorial/test-2.jpg'));
  reset role;
  r := r || ' log_rows=' || (select count(*) from private.organizer_log where new_value = 'gallery photo sent by a classmate' and at > now() - interval '1 minute');
  raise exception 'ROLLED-BACK TEST RESULTS: %', r;
end $t$;
