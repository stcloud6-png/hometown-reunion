-- T-shirt requests and the organizers' copy-ready paid list (2026-12-17).
-- Once an order is with the treasurer, a classmate can't change it: they send a request
-- (change / add / remove), and the order changes only when the treasurer approves it.
-- Additive: one new private table; existing orders are not touched.

-- Keep the earlier definitions of the functions replaced below.
create table if not exists private.bk_20261217_functions as
  select p.oid::regprocedure::text as signature, pg_get_functiondef(p.oid) as definition, now() as saved_at
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (('public', 'jul_shirt_save'), ('private', 'tshirt_me'));
alter table private.bk_20261217_functions enable row level security;
revoke all on private.bk_20261217_functions from public, anon, authenticated;

create table private.tshirt_requests (
  id bigint generated always as identity primary key,
  reunion text not null references public.reunions(code),
  roster_id uuid not null references public.roster(id) on delete cascade,
  kind text not null check (kind in ('change', 'add', 'remove')),
  order_id bigint references public.tshirt_orders(id) on delete set null,
  old_size text,
  old_qty integer,
  size text check (size in ('XS','S','M','L','XL','XXL','XXXL','4XL','5XL')),
  qty integer check (qty between 1 and 20),
  note text check (length(note) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.roster(id) on delete set null,
  decided_at timestamptz,
  decision_note text check (length(decision_note) <= 300)
);
create unique index tshirt_requests_one_per_order on private.tshirt_requests (order_id) where status = 'pending' and order_id is not null;
create unique index tshirt_requests_one_add on private.tshirt_requests (reunion, roster_id) where status = 'pending' and kind = 'add';
create index tshirt_requests_roster on private.tshirt_requests (roster_id, reunion);
alter table private.tshirt_requests enable row level security;
revoke all on private.tshirt_requests from public, anon, authenticated;

-- The shirt manager, or whoever is the reunion's current treasurer.
create or replace function private.tshirt_me(p_reunion text)
 returns uuid language sql stable security definer set search_path to '' as $$
  select r.id from public.roster r
   where public.app_current_email() is not null
     and lower(r.claimed_email) = public.app_current_email() and r.status = 'claimed'
     and (exists (select 1 from private.tshirt_managers m where m.reunion = p_reunion and m.roster_id = r.id)
       or exists (select 1 from private.reunion_roles x where x.reunion = p_reunion and x.role = 'treasurer' and x.roster_id = r.id))
   limit 1 $$;

-- Classmate: own order lines plus waiting and recently decided requests.
create function public.tshirt_my_orders(p_reunion text)
 returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare me uuid := private.jul_me();
begin
  if me is null then raise exception 'claimed name required'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'size', t.size, 'qty', t.qty, 'paid', t.paid) order by t.id)
                          from public.tshirt_orders t where t.roster_id = me and t.reunion = p_reunion), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'order_id', q.order_id, 'old_size', q.old_size, 'old_qty', q.old_qty,
                                   'size', q.size, 'qty', q.qty, 'note', q.note, 'status', q.status, 'created_at', q.created_at,
                                   'decided_at', q.decided_at, 'decision_note', q.decision_note) order by q.id desc)
                            from private.tshirt_requests q
                           where q.roster_id = me and q.reunion = p_reunion
                             and (q.status = 'pending' or (q.status in ('approved', 'declined') and q.decided_at > now() - interval '30 days'))), '[]'::jsonb));
end $$;

create function public.tshirt_request(p_reunion text, p_kind text, p_order_id bigint, p_size text, p_qty integer, p_note text)
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.jul_me(); o public.tshirt_orders;
begin
  if me is null then raise exception 'claimed name required'; end if;
  if not exists (select 1 from public.reunions where code = p_reunion and active) then raise exception 'unknown reunion'; end if;
  if p_kind is null or p_kind not in ('change', 'add', 'remove') then raise exception 'bad request'; end if;
  if length(coalesce(p_note, '')) > 300 then raise exception 'Please keep the note under 300 characters.'; end if;
  if p_kind in ('change', 'add') then
    if p_size is null or p_size not in ('XS','S','M','L','XL','XXL','XXXL','4XL','5XL') then raise exception 'Please pick a size.'; end if;
    if p_qty is null or p_qty < 1 or p_qty > 20 then raise exception 'Please pick how many.'; end if;
  end if;
  if p_kind = 'add' then
    if p_qty > 5 then raise exception 'Please ask for up to 5 shirts at a time.'; end if;
    if exists (select 1 from private.tshirt_requests where roster_id = me and reunion = p_reunion and kind = 'add' and status = 'pending') then
      raise exception 'You already have a new-shirt request waiting. Withdraw it first to send a different one.';
    end if;
  else
    select * into o from public.tshirt_orders where id = p_order_id and roster_id = me and reunion = p_reunion;
    if o.id is null then raise exception 'That shirt order isn''t on your name any more. Please reopen this page.'; end if;
    if exists (select 1 from private.tshirt_requests where order_id = o.id and status = 'pending') then
      raise exception 'You already have a request waiting for this shirt. Withdraw it first to send a different one.';
    end if;
    if p_kind = 'change' and o.size is not distinct from p_size and o.qty = p_qty then raise exception 'That''s the same as your current order.'; end if;
    if p_kind = 'change' and p_qty > o.qty and (o.paid or p_qty > 5) then
      raise exception 'To get more shirts, please ask for another shirt instead.';
    end if;
  end if;
  insert into private.tshirt_requests (reunion, roster_id, kind, order_id, old_size, old_qty, size, qty, note)
  values (p_reunion, me, p_kind, o.id, o.size, o.qty,
          case when p_kind <> 'remove' then p_size end, case when p_kind <> 'remove' then p_qty end, nullif(trim(p_note), ''));
  return public.tshirt_my_orders(p_reunion);
end $$;

create function public.tshirt_request_withdraw(p_id bigint)
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.jul_me(); rc text;
begin
  if me is null then raise exception 'claimed name required'; end if;
  update private.tshirt_requests set status = 'withdrawn', decided_at = now()
   where id = p_id and roster_id = me and status = 'pending' returning reunion into rc;
  if rc is null then raise exception 'That request was already answered. Please reopen this page.'; end if;
  return public.tshirt_my_orders(rc);
end $$;

-- Treasurer: how many requests are waiting, per reunion (empty for everyone else).
create function public.tshirt_requests_pending()
 returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_object_agg(u.code, (select count(*) from private.tshirt_requests q where q.reunion = u.code and q.status = 'pending')), '{}'::jsonb)
    from public.reunions u where private.tshirt_me(u.code) is not null $$;

create function public.tshirt_requests_list(p_reunion text)
 returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if private.tshirt_me(p_reunion) is null then raise exception 'T-shirt manager only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', r.display_name, 'kind', q.kind, 'order_id', q.order_id,
            'old_size', q.old_size, 'old_qty', q.old_qty, 'size', q.size, 'qty', q.qty, 'note', q.note, 'created_at', q.created_at,
            'now_size', o.size, 'now_qty', o.qty, 'now_paid', o.paid, 'missing', q.kind <> 'add' and o.id is null) order by q.id)
      from private.tshirt_requests q join public.roster r on r.id = q.roster_id
      left join public.tshirt_orders o on o.id = q.order_id
     where q.reunion = p_reunion and q.status = 'pending'), '[]'::jsonb);
end $$;

create function public.tshirt_request_decide(p_id bigint, p_approve boolean, p_note text)
 returns void language plpgsql security definer set search_path to '' as $$
declare q private.tshirt_requests; v uuid; vn text; nm text; o public.tshirt_orders; n public.tshirt_orders;
begin
  select * into q from private.tshirt_requests where id = p_id for update;
  if q.id is not null then v := private.tshirt_me(q.reunion); end if;
  if v is null then raise exception 'T-shirt manager only'; end if;
  if q.status <> 'pending' then raise exception 'This request was already answered or withdrawn.'; end if;
  if p_approve is null then raise exception 'bad answer'; end if;
  if length(coalesce(p_note, '')) > 300 then raise exception 'Please keep the note under 300 characters.'; end if;
  select display_name into vn from public.roster where id = v;
  select display_name into nm from public.roster where id = q.roster_id;

  if p_approve then
    if q.kind = 'add' then
      insert into public.tshirt_orders (reunion, roster_id, size, qty, paid, note, updated_by)
      values (q.reunion, q.roster_id, q.size, q.qty, false, 'Added on request', v) returning * into n;
      insert into private.tshirt_log (actor_roster_id, actor_name, action, order_id, name, new)
      values (v, vn, 'add (request approved)', n.id, nm, to_jsonb(n) - 'updated_by');
    else
      select * into o from public.tshirt_orders where id = q.order_id and reunion = q.reunion and roster_id = q.roster_id for update;
      if o.id is null then raise exception 'That shirt line was removed or moved. Please decline this request.'; end if;
      if q.kind = 'change' then
        if o.paid and q.qty > o.qty then
          raise exception 'This line is already paid, so it can''t grow. Decline it and ask them to request another shirt.';
        end if;
        update public.tshirt_orders t set size = q.size, qty = q.qty, updated_by = v, updated_at = now() where t.id = o.id returning * into n;
        insert into private.tshirt_log (actor_roster_id, actor_name, action, order_id, name, old, new)
        values (v, vn, 'edit (request approved)', o.id, nm, to_jsonb(o) - 'updated_by', to_jsonb(n) - 'updated_by');
        if o.from_planner then
          update public.jul_plans set shirt_size = q.size, shirt_qty = least(q.qty, 5), updated_at = now() where roster_id = q.roster_id;
        end if;
      else
        insert into private.tshirt_log (actor_roster_id, actor_name, action, order_id, name, old)
        values (v, vn, 'delete (request approved)', o.id, nm, to_jsonb(o) - 'updated_by');
        delete from public.tshirt_orders where id = o.id;
        if o.from_planner then
          update public.jul_plans set shirt_size = null, shirt_qty = null, updated_at = now(),
                 shirt_choice = case when exists (select 1 from public.tshirt_orders t where t.roster_id = q.roster_id and t.reunion = 'jan2027') then 'use_jan' else 'none' end
           where roster_id = q.roster_id;
        end if;
      end if;
    end if;
  end if;
  update private.tshirt_requests set status = case when p_approve then 'approved' else 'declined' end,
         decided_by = v, decided_at = now(), decision_note = nullif(trim(p_note), '') where id = q.id;
end $$;

-- July choice: the first order goes straight to the treasurer; after that it is locked (requests only).
create or replace function public.jul_shirt_save(p_choice text, p_size text, p_qty integer)
 returns jsonb language plpgsql security definer set search_path to '' as $$
declare me uuid := private.jul_me(); has_jan boolean; o public.tshirt_orders; v_name text; v_note text; q int := greatest(1, least(5, coalesce(p_qty, 1)));
        ordering boolean := p_choice in ('reorder', 'first');
begin
  if me is null then raise exception 'claimed name required'; end if;
  if p_choice is null or p_choice not in ('use_jan','reorder','first','none') then raise exception 'bad shirt choice'; end if;
  perform 1 from public.roster where id = me for update; -- one save at a time per classmate
  has_jan := exists (select 1 from public.tshirt_orders where roster_id = me and reunion = 'jan2027');
  if p_choice in ('use_jan','reorder') and not has_jan then raise exception 'no January shirt order on file'; end if;
  if p_choice = 'first' and has_jan then raise exception 'you already have a January shirt order: choose re-order instead'; end if;
  if ordering and (p_size is null or p_size not in ('XS','S','M','L','XL','XXL','XXXL','4XL','5XL')) then raise exception 'pick a size'; end if;
  select * into o from public.tshirt_orders where roster_id = me and reunion = 'jul2027' order by id limit 1;
  if o.id is not null then
    if ordering and o.size is not distinct from p_size and o.qty = q then return public.jul_shirt_get(); end if;
    raise exception 'Your July shirt order is already with the class organizer/treasurer. Please send a change request instead.';
  end if;
  if ordering then
    select display_name into v_name from public.roster where id = me;
    v_note := case when p_choice = 'reorder' then 'Re-order (has Jan shirt: ' || coalesce(private.jan_shirt_text(me), '') || ')' else 'First shirt (no Jan order)' end;
    insert into public.tshirt_orders (reunion, roster_id, size, qty, paid, note, from_planner, updated_by, updated_at)
    values ('jul2027', me, p_size, q, false, v_note, true, me, now()) returning * into o;
    insert into private.tshirt_log (actor_roster_id, actor_name, action, order_id, name, new)
    values (me, v_name, 'add (classmate, July planner)', o.id, v_name, to_jsonb(o) - 'updated_by');
  end if;
  insert into public.jul_plans as j (roster_id, shirt_choice, shirt_size, shirt_qty, updated_at)
  values (me, p_choice, case when ordering then p_size end, case when ordering then q end, now())
  on conflict (roster_id) do update set shirt_choice = excluded.shirt_choice, shirt_size = excluded.shirt_size, shirt_qty = excluded.shirt_qty, updated_at = now();
  return public.jul_shirt_get();
end $$;

-- Organizers: everyone on the paid list and every paid shirt, for the "Copy list" button.
-- Unpaid orders and contact details are never included.
create function public.org_paid_summary(p_reunion text)
 returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if private.org_me() is null and private.tshirt_me(p_reunion) is null then raise exception 'organizers only'; end if;
  if not exists (select 1 from public.reunions where code = p_reunion and active) then raise exception 'unknown reunion'; end if;
  return (
    with paid as (
      select r.id, r.display_name as name
        from public.roster r
        left join public.people p on p.id = r.person_id and not p.hidden and not p.is_test
        left join public.roster_reunion rr on rr.roster_id = r.id and rr.reunion = p_reunion
        left join public.jul_plans j on j.roster_id = r.id
       where r.status in ('claimed', 'unclaimed')
         and case when p_reunion = 'jul2027' then coalesce(rr.paid, false) or coalesce(j.paid_confirmed, false)
                  else coalesce(r.organizer_status = 'paid', false) or coalesce(p.yacht_status = 'paid', false) end),
    shirts as (
      select t.roster_id as id, coalesce(r.display_name, t.name_text) as name, bool_or(t.shirt_only) as shirt_only,
             jsonb_agg(jsonb_build_object('size', t.size, 'qty', t.qty) order by t.id) as lines
        from public.tshirt_orders t left join public.roster r on r.id = t.roster_id
       where t.reunion = p_reunion and t.paid
       group by t.roster_id, coalesce(r.display_name, t.name_text))
    select jsonb_build_object('reunion', p_reunion, 'label', (select label from public.reunions where code = p_reunion),
      'people', coalesce(jsonb_agg(jsonb_build_object('name', coalesce(paid.name, shirts.name), 'on_paid_list', paid.id is not null,
                  'shirt_only', coalesce(shirts.shirt_only, false), 'shirts', coalesce(shirts.lines, '[]'::jsonb))
                  order by lower(coalesce(paid.name, shirts.name))), '[]'::jsonb))
      from paid full join shirts on shirts.id = paid.id);
end $$;

revoke all on function public.tshirt_my_orders(text), public.tshirt_request(text, text, bigint, text, integer, text), public.tshirt_request_withdraw(bigint),
  public.tshirt_requests_pending(), public.tshirt_requests_list(text), public.tshirt_request_decide(bigint, boolean, text), public.org_paid_summary(text)
  from public, anon;
grant execute on function public.tshirt_my_orders(text), public.tshirt_request(text, text, bigint, text, integer, text), public.tshirt_request_withdraw(bigint),
  public.tshirt_requests_pending(), public.tshirt_requests_list(text), public.tshirt_request_decide(bigint, boolean, text), public.org_paid_summary(text)
  to authenticated;
