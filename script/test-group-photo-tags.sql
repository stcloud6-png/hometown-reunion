-- Rolled-back test for 20261218_group_photo_tags.sql: run in one transaction with the migration; the last line always raises, so nothing persists.
do $t$
declare r text := ''; a_email text; o_email text; rid uuid; tid uuid; j jsonb; ph text := 'groups/2012-0123456789abcdef.jpg';
begin
  select lower(x.claimed_email) into a_email from public.roster x where x.status='claimed' and x.claimed_email is not null and not exists (select 1 from private.organizers o where o.roster_id=x.id) order by x.id limit 1;
  select lower(x.claimed_email) into o_email from private.organizers o join public.roster x on x.id=o.roster_id where x.status='claimed' and x.claimed_email is not null limit 1;
  select id into rid from public.roster where status='unclaimed' order by id limit 1;
  set local role anon; perform set_config('request.jwt.claims','{"role":"anon"}',true);
  begin perform public.group_photo_tags(ph); r:=r||' anon_see=ALLOWED'; exception when others then r:=r||' anon_see=refused'; end;
  reset role; set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'email','nobody@example.com','role','authenticated','amr',jsonb_build_array(jsonb_build_object('method','otp')))::text,true);
  begin perform public.group_photo_tags(ph); r:=r||' stranger_see=ALLOWED'; exception when others then r:=r||' stranger_see=refused'; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'email',a_email,'role','authenticated','amr',jsonb_build_array(jsonb_build_object('method','otp')))::text,true);
  begin perform public.org_group_tag_save(ph,10,10,rid,null); r:=r||' classmate_tag=ALLOWED'; exception when others then r:=r||' classmate_tag=refused'; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'email',o_email,'role','authenticated','amr',jsonb_build_array(jsonb_build_object('method','otp')))::text,true);
  tid:=public.org_group_tag_save(ph,10.123,20,rid,null); perform public.org_group_tag_save(ph,30,20,null,'Rene Acuna'); perform public.org_group_tag_save(ph,50,20,null,null); perform public.org_group_tag_save(ph,60,20,null,null);
  begin perform public.org_group_tag_save(ph,70,20,rid,null); r:=r||' twice=ALLOWED'; exception when others then r:=r||' twice='||sqlerrm; end;
  begin perform public.org_group_tag_save('x',70,20,null,null); r:=r||' badphoto=ALLOWED'; exception when others then r:=r||' badphoto=refused'; end;
  begin perform public.org_group_tag_save(ph,170,20,null,null); r:=r||' badpos=ALLOWED'; exception when others then r:=r||' badpos=refused'; end;
  j:=public.group_photo_tags(ph); r:=r||' org='||(j->>'can_tag')||'/'||jsonb_array_length(j->'tags');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'email',a_email,'role','authenticated','amr',jsonb_build_array(jsonb_build_object('method','otp')))::text,true);
  j:=public.group_photo_tags(ph); r:=r||' classmate='||(j->>'can_tag')||'/'||jsonb_array_length(j->'tags')||' guests='||(select count(*) from jsonb_array_elements(j->'tags') t where (t->>'guest')::boolean and t->>'name'='Guest');
  begin perform public.org_group_tag_delete(tid); r:=r||' classmate_delete=ALLOWED'; exception when others then r:=r||' classmate_delete=refused'; end;
  begin perform 1 from private.group_photo_tags; r:=r||' table=READABLE'; exception when others then r:=r||' table=closed'; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid(),'email',o_email,'role','authenticated','amr',jsonb_build_array(jsonb_build_object('method','otp')))::text,true);
  perform public.org_group_tag_delete(tid); r:=r||' after_delete='||jsonb_array_length(public.group_photo_tags(ph)->'tags');
  raise exception 'TEST RESULT (rolled back):%', r;
end $t$;
