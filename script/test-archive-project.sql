-- Throwaway LOCAL database only, after script/test-cluster-phones.sql (uses its made-up people).
-- psql -v ON_ERROR_STOP=1 -f script/test-cluster-phones.sql -f script/test-archive-project.sql
reset role;
create schema auth; create schema storage;
create function auth.uid() returns uuid language sql stable as $$ select md5(nullif(current_setting('t.email', true), ''))::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text, owner_id text default auth.uid()::text, metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema auth, storage to anon, authenticated; grant select, insert on storage.objects to anon, authenticated;
create table private.t_log (actor uuid, action text, name text, new text);
create function private.org_log(p_actor uuid, p_action text, p_target uuid, p_target_name text, p_reunion text, p_old text, p_new text, p_detail jsonb) returns void language sql security definer as $$ insert into private.t_log values (p_actor, p_action, p_target_name, p_new) $$;
create function private.media_viewer() returns uuid language sql stable security definer as $$ select id from public.roster where lower(claimed_email) = public.app_current_email() and status = 'claimed' limit 1 $$;
create function private.memorial_can_approve() returns boolean language sql stable security definer as $$ select private.org_me() is not null $$;
create function private.org_require(p text) returns uuid language plpgsql stable security definer as $$ begin if private.org_me() is null then raise exception 'organizers only'; end if; return private.org_me(); end $$;
\i supabase/migrations/20261226_archive_project.sql
set role authenticated;
do $$ declare j jsonb; it uuid; nd uuid; ok boolean;
begin
  -- classmate
  perform set_config('t.email', 'np@x.invalid', false);
  j := public.archive_overview();
  assert jsonb_array_length(j->'needs') = 10 and j->'people' = 'null'::jsonb and not (j->>'can_approve')::boolean, 'overview';
  nd := (j->'needs'->0->>'id')::uuid;
  insert into storage.objects (bucket_id, name, metadata) values ('class-archive', 'project/a-1.jpg', '{"size":1000}'), ('class-archive', 'project/a-2.pdf', '{"size":1000}');
  begin insert into storage.objects (bucket_id, name) values ('class-archive', 'project/../x.html'); raise exception 'BAD PATH'; exception when insufficient_privilege then null; end;
  it := public.archive_submit('file', nd, 'Issue 1', 'secret note', array['project/a-1.jpg', 'project/a-2.pdf']);
  begin perform public.archive_submit('file', nd, 'Again', null, array['project/a-1.jpg']); raise exception 'REUSED'; exception when raise_exception then assert sqlerrm like 'File upload%', sqlerrm; end;
  begin perform public.archive_submit('link', nd, 'Bad', null, '{}', 'javascript:alert(1)'); raise exception 'BAD LINK'; exception when raise_exception then assert sqlerrm like 'Please paste%', sqlerrm; end;
  begin perform public.archive_submit('file', nd, 'None'); raise exception 'NO FILES'; exception when raise_exception then assert sqlerrm like 'Please send%', sqlerrm; end;
  perform public.archive_submit('promise', null, 'Two papers');
  perform public.archive_submit('link', null, 'Whole book', null, '{}', 'https://example.invalid/book');
  perform public.archive_me_save(array['scan','items'], false, 'hi');
  begin perform public.archive_me_save(array['nope'], false); raise exception 'BAD WAY'; exception when check_violation then null; end;
  begin perform public.org_archive_review(it, true); raise exception 'NOT ORG'; exception when raise_exception then assert sqlerrm = 'organizers only', sqlerrm; end;
  begin perform public.org_archive_need_save(null, 'x', '', 'needed'); raise exception 'NOT ORG'; exception when raise_exception then assert sqlerrm = 'organizers only', sqlerrm; end;
  begin perform 1 from private.archive_items; raise exception 'LEAK table'; exception when insufficient_privilege then null; end;
  -- another classmate: nothing waiting, then title only, never the file, link or note
  perform set_config('t.email', 'hid@x.invalid', false);
  assert jsonb_array_length(public.archive_overview()->'items') = 0, 'pending leaked';
  assert (select count(*) from storage.objects) = 0, 'files leaked';
  begin perform public.archive_submit('file', nd, 'Stolen', null, array['project/a-2.pdf']); raise exception 'STOLEN'; exception when raise_exception then assert sqlerrm like 'File upload%', sqlerrm; end;
  perform public.archive_withdraw(it);
  perform public.archive_me_save(array['test'], true);
  -- organizer
  perform set_config('t.email', 'org@x.invalid', false);
  j := public.archive_overview();
  assert jsonb_array_length(j->'items') = 3 and jsonb_array_length(j->'people') = 2 and (j->>'helpers')::int = 1, j::text;
  assert (select count(*) from storage.objects) = 2, 'organizer reads files';
  perform public.org_archive_review(it, true); perform public.org_archive_need_save(nd, 'Issue list', 'd', 'partly');
  perform public.org_archive_need_save(null, 'New one', '', 'needed'); perform public.org_archive_need_save(nd, '', '', '', true);
  perform set_config('t.email', 'hid@x.invalid', false);
  j := public.archive_overview();
  assert jsonb_array_length(j->'items') = 1 and j->'items'->0->>'title' = 'Issue 1' and j->'items'->0->>'note' is null and j->'items'->0->'paths' = '[]'::jsonb and j->'items'->0->>'url' is null, j::text;
  assert j->'me'->'ways' = '[]'::jsonb and (j->'me'->>'leave_out')::boolean and jsonb_array_length(j->'needs') = 10, j::text;
  -- not on the class list, pending sign-up, signed out
  foreach it in array array[null::uuid] loop null; end loop;
  perform set_config('t.email', 'p@x.invalid', false);
  assert public.archive_overview() is null, 'pending sign-up sees it';
  begin insert into storage.objects (bucket_id, name) values ('class-archive', 'project/p.jpg'); raise exception 'PENDING UPLOAD'; exception when insufficient_privilege then null; end;
  begin perform public.archive_submit('promise', null, 'x'); raise exception 'PENDING SUBMIT'; exception when raise_exception then assert sqlerrm like 'Please sign in%', sqlerrm; end;
  -- 20 waiting at most
  perform set_config('t.email', 't@x.invalid', false);
  for n in 1..20 loop perform public.archive_submit('promise', null, 'p' || n); end loop;
  begin perform public.archive_submit('promise', null, 'p21'); raise exception 'NO LIMIT'; exception when raise_exception then assert sqlerrm like 'You have 20%', sqlerrm; end;
end $$;
reset role;
do $$ begin assert (select count(*) from private.t_log where new = 'archive accepted') = 1; end $$;
insert into storage.objects (bucket_id, name, metadata) values ('class-archive', 'project/big.pdf', '{"size":700000000}');
set role authenticated;
do $$ begin perform set_config('t.email', 'np@x.invalid', false); assert not public.archive_upload_ok(), 'cap'; end $$;
reset role; set role anon;
do $$ begin perform public.archive_overview(); raise exception 'LEAK anon'; exception when insufficient_privilege then null; end $$;
\echo archive-project db: all checks passed
