-- Temporary private code for the interest clusters' phone numbers, without a sign-in (owner, 2026-12-22: 14 days during kickoff).
-- The code is long and random; only its SHA-256 is stored, in a separate step that is not in this public repo. It ends by itself.
-- Numbers a classmate has hidden from the class are never returned here. org_cluster_phones() (sign-in) is unchanged.
-- Turn off now:  update private.phone_codes set off_at = now() where off_at is null;
-- Rollback:      drop function public.cluster_phones_by_code(text); drop table private.phone_codes;
create table private.phone_codes (
  code_sha256 text primary key check (code_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at <= created_at + interval '14 days'),
  off_at timestamptz,
  uses integer not null default 0,
  last_used_at timestamptz
);
alter table private.phone_codes enable row level security;
revoke all on private.phone_codes from public, anon, authenticated;

create or replace function public.cluster_phones_by_code(p_code text)
returns jsonb language plpgsql volatile security definer set search_path to '' as $$
declare v_until timestamptz;
begin
  update private.phone_codes c set uses = c.uses + 1, last_used_at = now()
   where c.code_sha256 = encode(extensions.digest(upper(regexp_replace(left(coalesce(p_code, ''), 100), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex')
     and c.off_at is null and c.expires_at > now()
  returning c.expires_at into v_until;
  if v_until is null then raise exception 'code not valid' using errcode = '28000'; end if;
  return jsonb_build_object('until', v_until, 'phones', coalesce((
    select jsonb_agg(jsonb_build_object('person_id', p.id, 'phone', btrim(d.phone), 'whatsapp', coalesce(d.whatsapp, false), 'shared', true))
      from public.people p
      join lateral (select r.id from public.roster r
                     where r.status = 'claimed' and lower(r.claimed_email) = lower(p.email) limit 1) r on true
      join public.directory d on d.roster_id = r.id
     where not coalesce(p.is_test, false) and not coalesce(p.hidden, false)
       and coalesce(d.show_phone, true) and coalesce(btrim(d.phone), '') <> ''), '[]'::jsonb));
end $$;
revoke all on function public.cluster_phones_by_code(text) from public;
grant execute on function public.cluster_phones_by_code(text) to anon, authenticated;
