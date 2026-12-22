-- 2026-12-21: access codes for the demo tour (demo.bhs87.com, made-up data only) (owner).
-- One code per person, ends by itself (7 days unless chosen otherwise), can be turned off at once, and logs its visits.
-- A code opens the demo only: it is not a site sign-in and reaches no classmate data.
-- Additive: two private tables, one private helper, five functions. Nothing existing changes.
-- Rollback: drop the five public functions and private.demo_new_code(), then private.demo_visits, private.demo_codes.
create table private.demo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  label text not null check (length(btrim(label)) between 1 and 80),
  created_by uuid references public.roster(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  turned_off_at timestamptz
);
create table private.demo_visits (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references private.demo_codes(id) on delete cascade,
  token_hash text not null unique,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  screens text[] not null default '{}'
);
create index demo_visits_code on private.demo_visits (code_id, started_at desc);
alter table private.demo_codes enable row level security;
alter table private.demo_visits enable row level security;
revoke all on private.demo_codes, private.demo_visits from public, anon, authenticated;

-- 10 characters, 32 choices each (no I, O, 0 or 1): far too many to guess.
create function private.demo_new_code() returns text
language sql volatile set search_path to '' as $$
  with r as (select decode(replace(gen_random_uuid()::text, '-', ''), 'hex') a, decode(replace(gen_random_uuid()::text, '-', ''), 'hex') b)
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + (case when i < 5 then get_byte(r.a, i) else get_byte(r.b, i - 5) end) % 32, 1), '' order by i)
    from r, generate_series(0, 9) i
$$;
revoke all on function private.demo_new_code() from public, anon, authenticated;

-- Visitor enters a code: returns a visit token, or null. A code works in one browser at a time: the newest visit wins.
create function public.demo_enter(p_code text) returns text
language plpgsql security definer set search_path to '' as $$
declare c uuid; t text;
begin
  select d.id into c from private.demo_codes d
   where d.code = upper(regexp_replace(left(coalesce(p_code, ''), 40), '[^A-Za-z0-9]', '', 'g'))
     and d.turned_off_at is null and d.expires_at > now() for update;
  if c is null then return null; end if;
  t := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  update private.demo_visits set ended_at = now() where code_id = c and ended_at is null;
  insert into private.demo_visits (code_id, token_hash) values (c, encode(sha256(convert_to(t, 'UTF8')), 'hex'));
  return t;
end $$;

-- Is this visit still allowed? Also notes the screen opened.
create function public.demo_check(p_token text, p_screen text) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  update private.demo_visits v
     set last_seen_at = now(),
         screens = case when p_screen ~ '^[a-z]{1,20}$' and not (p_screen = any (v.screens)) and cardinality(v.screens) < 20
                        then v.screens || p_screen else v.screens end
    from private.demo_codes d
   where d.id = v.code_id and v.token_hash = encode(sha256(convert_to(left(coalesce(p_token, ''), 100), 'UTF8')), 'hex')
     and v.ended_at is null and d.turned_off_at is null and d.expires_at > now();
  return found;
end $$;

-- Top level (Ralph, John, Frank): codes with their visits.
create function public.org_demo_codes() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.org_require_top();
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'code', d.code, 'label', d.label, 'by', r.display_name,
      'created_at', d.created_at, 'expires_at', d.expires_at, 'turned_off_at', d.turned_off_at,
      'visits', coalesce((select jsonb_agg(jsonb_build_object('started_at', v.started_at, 'last_seen_at', v.last_seen_at, 'screens', v.screens) order by v.started_at desc)
                            from (select * from private.demo_visits x where x.code_id = d.id order by x.started_at desc limit 20) v), '[]'::jsonb)
    ) order by d.created_at desc)
    from private.demo_codes d left join public.roster r on r.id = d.created_by), '[]'::jsonb);
end $$;

create function public.org_demo_code_create(p_label text, p_days integer default 7) returns text
language plpgsql security definer set search_path to '' as $$
declare me uuid := private.org_require_top(); v text; l text := btrim(coalesce(p_label, ''));
begin
  if l = '' or length(l) > 80 then raise exception 'Say who the code is for (up to 80 characters).'; end if;
  if p_days is null or p_days not between 1 and 30 then raise exception 'Choose 1 to 30 days.'; end if;
  v := private.demo_new_code();
  insert into private.demo_codes (code, label, created_by, expires_at) values (v, l, me, now() + make_interval(days => p_days));
  perform private.org_log(me, 'demo_code', null, l, null, null, 'created', null);
  return v;
end $$;

create function public.org_demo_code_off(p_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare me uuid := private.org_require_top(); l text;
begin
  update private.demo_codes set turned_off_at = now() where id = p_id and turned_off_at is null returning label into l;
  if l is null then return; end if;
  update private.demo_visits set ended_at = now() where code_id = p_id and ended_at is null;
  perform private.org_log(me, 'demo_code', null, l, null, null, 'turned off', null);
end $$;

revoke all on function public.demo_enter(text), public.demo_check(text, text), public.org_demo_codes(), public.org_demo_code_create(text, integer), public.org_demo_code_off(uuid) from public, anon, authenticated;
grant execute on function public.demo_enter(text), public.demo_check(text, text) to anon, authenticated;
grant execute on function public.org_demo_codes(), public.org_demo_code_create(text, integer), public.org_demo_code_off(uuid) to authenticated;
