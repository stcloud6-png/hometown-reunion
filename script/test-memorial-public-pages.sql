-- Rolled-back test for 20261215_memorial_public_pages.sql (run together with the migration; nothing persists).
do $t$
declare r text := ''; j jsonb; n int; org_email text;
begin
  r := r || ' short1=' || private.short_name('Derek Miller');
  r := r || ' short2=' || private.short_name('Sandi Graves (Rogers)');
  r := r || ' short3=' || private.short_name('John A. Smith Jr.');
  r := r || ' short4=' || private.short_name('Cher');
  select count(*), count(distinct slug) into n from private.memorial_slugs(); r := r || ' slugs=' || n;
  r := r || ' distinct=' || (select count(distinct slug) from private.memorial_slugs());
  r := r || ' alex=' || coalesce((select slug from private.memorial_slugs() where key = 'r:d24d38c2-fa58-4d00-a9aa-1149675fc200'), 'NONE');
  r := r || ' sandi=' || coalesce((select slug from private.memorial_slugs() where key = 'yb:Sandi Rogers'), 'NONE');

  set local role anon;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  j := public.memorial_public_pages();
  r := r || ' anon_pages=' || jsonb_array_length(j) || ' any_bio_key=' || (select count(*) from jsonb_array_elements(j) x where x ? 'bio');
  r := r || ' anon_sandi_bio=' || coalesce(public.memorial_page('yb:Sandi Rogers')->>'bio', 'NULL');
  r := r || ' anon_slug=' || coalesce(public.memorial_page('yb:Sandi Rogers')->>'slug', 'NULL');
  r := r || ' anon_has_bio=' || (select count(*) from public.memorial_page_counts() where has_bio);
  reset role;

  select lower(x.claimed_email) into org_email from private.organizers o join public.roster x on x.id = o.roster_id where o.top_level and x.claimed_email is not null limit 1;
  set local role authenticated;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'email', org_email, 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method','otp')))::text, true);
  r := r || ' org_sandi_bio_len=' || coalesce(char_length(public.memorial_page('yb:Sandi Rogers')->>'bio')::text, 'NULL');
  r := r || ' org_has_bio=' || (select count(*) from public.memorial_page_counts() where has_bio);
  reset role;
  raise exception 'ROLLED-BACK TEST RESULTS: %', r;
end $t$;
