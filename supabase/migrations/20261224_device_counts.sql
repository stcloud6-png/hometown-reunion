-- "Is this your own device?" tally (owner, 2026-12-24). Running totals only: no name, email, account or exact time is kept.
-- Additive: one private table and two functions. No existing table, function or row changes.
-- Rollback: drop function public.device_count(text, boolean), public.org_device_stats(); drop table private.device_counts;
create table private.device_counts (
  day date not null,
  device text not null check (device in ('phone', 'tablet', 'computer')),
  own boolean not null,
  n integer not null default 0 check (n >= 0),
  primary key (day, device, own)
);
alter table private.device_counts enable row level security;
revoke all on private.device_counts from public, anon, authenticated;

create function public.device_count(p_device text, p_own boolean) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if public.app_current_email() is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if public.app_is_test_account() then return; end if;
  insert into private.device_counts as c (day, device, own, n) values ((now() at time zone 'America/New_York')::date, p_device, p_own, 1)
  on conflict (day, device, own) do update set n = c.n + 1;
end $$;

create function public.org_device_stats() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if private.org_me() is null and not public.app_is_admin() then
    raise exception 'organizers and admins only' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('device', s.device, 'own', s.own, 'total', s.total, 'last30', s.last30) order by s.device, s.own desc)
    from (select c.device, c.own, sum(c.n) as total,
                 coalesce(sum(c.n) filter (where c.day > (now() at time zone 'America/New_York')::date - 30), 0) as last30
            from private.device_counts c group by c.device, c.own) s), '[]'::jsonb);
end $$;

revoke all on function public.device_count(text, boolean), public.org_device_stats() from public, anon;
grant execute on function public.device_count(text, boolean), public.org_device_stats() to authenticated;
