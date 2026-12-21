-- REVIEW / TEST ONLY. Apply to isolated database first.
-- Never enable earning before POS redemption integration and end-to-end tests.
begin;
create schema kbr_stamp_private;
revoke all on schema kbr_stamp_private from public, anon, authenticated;
create table kbr_stamp_private.settings (
  singleton boolean primary key default true check(singleton),
  launch_at timestamptz, -- NULL is disabled; set only on approved launch
  check(singleton)
);
insert into kbr_stamp_private.settings default values;
create table kbr_stamp_private.identities (
  user_id uuid primary key references public.kbr_customer_profiles(user_id) on delete restrict,
  card_id uuid not null unique default gen_random_uuid(),
  membership_number text not null unique check(membership_number ~ '^8[0-9]{11}$'),
  created_at timestamptz not null default now()
);
create table kbr_stamp_private.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references kbr_stamp_private.identities(user_id),
  started_at timestamptz not null,
  expires_at timestamptz not null check(expires_at>started_at),
  redeemed_at timestamptz,
  redemption_order_id uuid unique references public.kbr_orders(id),
  check((redeemed_at is null)=(redemption_order_id is null))
);
create index on kbr_stamp_private.cards(user_id,started_at);
create table kbr_stamp_private.stamps (
  order_id uuid not null references public.kbr_orders(id),
  unit_id text not null check(length(unit_id) between 1 and 100),
  user_id uuid not null references kbr_stamp_private.identities(user_id),
  card_id uuid not null references kbr_stamp_private.cards(id),
  awarded_at timestamptz not null,
  revoked_at timestamptz,
  primary key(order_id,unit_id)
);
create index on kbr_stamp_private.stamps(card_id) where revoked_at is null;
alter table kbr_stamp_private.settings enable row level security;
alter table kbr_stamp_private.identities enable row level security;
alter table kbr_stamp_private.cards enable row level security;
alter table kbr_stamp_private.stamps enable row level security;
revoke all on all tables in schema kbr_stamp_private from public,anon,authenticated;

-- Stable identifier independent of auth UUID; creation never modifies points.
create function kbr_stamp_private.ensure_identity(p_uid uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare result uuid; candidate text; attempts integer:=0;
begin
  loop
    select card_id into result from kbr_stamp_private.identities where user_id=p_uid for update;
    if found then return result; end if;
    -- Independent random public identifier; reserve prefix 8 to avoid Philippine phone formats.
    candidate:='8'||lpad((('x'||left(replace(gen_random_uuid()::text,'-',''),12))::bit(48)::bigint % 100000000000)::text,11,'0');
    insert into kbr_stamp_private.identities(user_id,membership_number) values(p_uid,candidate)
    on conflict do nothing returning card_id into result;
    if found then return result; end if;
    attempts:=attempts+1;
    if attempts>=10 then raise exception 'Could not issue membership number'; end if;
  end loop;
end $$;

-- Only the signed-in customer can issue/read their own card.
create function public.kbr_stamp_card_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); token uuid; cards jsonb; launch timestamptz; membership text;
begin
  if uid is null or not exists(select 1 from auth.users where id=uid and not coalesce((raw_app_meta_data->>'kbr_temporary_password')::boolean,false))
    then raise exception 'Customer sign-in and permanent password required'; end if;
  if not exists(select 1 from public.kbr_customer_profiles where user_id=uid)
    then raise exception 'Customer account not found'; end if;
  token:=kbr_stamp_private.ensure_identity(uid);
  select membership_number into strict membership from kbr_stamp_private.identities where user_id=uid;
  select launch_at into launch from kbr_stamp_private.settings;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'stamps',
    (select count(*) from kbr_stamp_private.stamps s where s.card_id=c.id and s.revoked_at is null),
    'startedAt',c.started_at,'expiresAt',c.expires_at,'redeemedAt',c.redeemed_at)
    order by c.started_at,c.id),'[]'::jsonb) into cards
  from kbr_stamp_private.cards c where c.user_id=uid and c.expires_at>statement_timestamp() and c.redeemed_at is null;
  return jsonb_build_object('payload','KBR-CARD:'||token::text,'membershipNumber',membership,'cards',cards,
   'enabled',coalesce(launch<=statement_timestamp(),false),'requiredStamps',9);
end $$;
revoke all on function public.kbr_stamp_card_snapshot() from public,anon,authenticated;
grant execute on function public.kbr_stamp_card_snapshot() to authenticated;

-- New QR exclusively identifies; staff permission still required.
-- Legacy scanner stays untouched until coordinated cutover.
create function public.kbr_link_stamp_card(p_order_number bigint,p_qr text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
  if auth.uid() is null or coalesce(public.kbr_role(),'') not in ('owner','operator')
    then raise exception 'Staff login required'; end if;
  if coalesce(p_qr,'') !~* '^KBR-CARD:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then raise exception 'Invalid KBR card'; end if;
  select user_id into uid from kbr_stamp_private.identities where card_id=substring(p_qr from 10)::uuid;
  if uid is null then raise exception 'Card not found'; end if;
  return public.kbr_link_customer_qr_to_order(p_order_number,'KBR-CUSTOMER:'||uid::text);
end $$;
revoke all on function public.kbr_link_stamp_card(bigint,text) from public,anon,authenticated;
grant execute on function public.kbr_link_stamp_card(bigint,text) to authenticated;

-- Staff-only membership lookup; reject ambiguous legacy codes.
create function public.kbr_lookup_customer_by_membership(p_membership text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare code text:=upper(replace(trim(coalesce(p_membership,'')),'-','')); matches integer; who uuid; label text; token uuid;
begin
  if auth.uid() is null or coalesce(public.kbr_role(),'') not in ('owner','operator')
    then raise exception 'Staff login required'; end if;
  if code !~ '^[0-9A-F]{12}$' then raise exception 'Invalid membership ID'; end if;
  select count(*),(array_agg(p.user_id))[1] into matches,who
  from public.kbr_customer_profiles p
  left join kbr_stamp_private.identities i on i.user_id=p.user_id
  where i.membership_number=code or upper(left(replace(p.user_id::text,'-',''),12))=code;
  if matches=0 then raise exception 'Membership ID not found'; end if;
  if matches<>1 then raise exception 'Ambiguous membership ID; scan the customer QR instead'; end if;
  select display_name into label from public.kbr_customer_profiles where user_id=who;
  select card_id into token from kbr_stamp_private.identities where user_id=who and membership_number=code;
  return jsonb_build_object('customerName',label,'customerCode',case when token is not null then 'KBR-CARD:'||token::text else code end);
end $$;
revoke all on function public.kbr_lookup_customer_by_membership(text) from public,anon,authenticated;
grant execute on function public.kbr_lookup_customer_by_membership(text) to authenticated;

-- Working expiry calculation: six calendar months in shop timezone.
create function kbr_stamp_private.expires(p_start timestamptz) returns timestamptz
language sql immutable set search_path='' as $$
 select ((p_start at time zone 'Asia/Manila')+interval '6 months') at time zone 'Asia/Manila';
$$;

-- Only positive-price, non-cancelled, non-food, non-points drink units.
-- Explicit exclusion for ice cream; Specials drinks and discounted drinks qualify.
create function kbr_stamp_private.eligible_units(p_units jsonb) returns table(unit_id text)
language sql immutable set search_path='' as $$
 select distinct u->>'uid'
 from jsonb_array_elements(case when jsonb_typeof(p_units)='array' then p_units else '[]'::jsonb end) u
 where length(coalesce(u->>'uid','')) between 1 and 100
 and lower(coalesce(u->>'food','false'))='false'
 and lower(coalesce(u->>'cancelled','false'))='false'
 and lower(coalesce(u->>'paidByPoints','false'))='false'
 and lower(coalesce(u->>'paidByStamp','false'))='false'
 and lower(coalesce(u->>'category','')) in ('coffee series','matcha series','frappe & smoothies','milk tea series','milktea series','soda','floats','specials')
 and case when coalesce(u->>'price','') ~ '^[0-9]+([.][0-9]+)?$'
   then (u->>'price')::numeric>0 else false end
 and case when coalesce(u->>'discountPercent','0') ~ '^[0-9]+([.][0-9]+)?$'
   then (coalesce(u->>'discountPercent','0'))::numeric<100 else false end;
$$;

-- Reconcile a POS receipt after completion, QR link, status change or settlement.
-- Caller must be a database trigger, not a public API. Serialize per customer;
-- immutable order/unit uniqueness means no duplicate awards on retries.
create function kbr_stamp_private.reconcile(p_order uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare o public.kbr_orders; uid uuid; online_uid uuid; launch timestamptz;
  ts timestamptz:=statement_timestamp(); card uuid; unit text; issued uuid;
begin
  select launch_at into launch from kbr_stamp_private.settings;
  if launch is null or launch>ts then return; end if;
  select * into o from public.kbr_orders where id=p_order;
  if not found or o.created_at<launch then return; end if;
  -- Serialize reversals with any simultaneous awards on the same customer's card.
  perform 1 from kbr_stamp_private.identities i where i.user_id in
    (select s.user_id from kbr_stamp_private.stamps s where s.order_id=p_order) for update;
  -- Reverse entire orders or individual units that were cancelled.
  update kbr_stamp_private.stamps s set revoked_at=ts
    where s.order_id=p_order and s.revoked_at is null and
      (o.status='cancelled' or not exists(select 1 from kbr_stamp_private.eligible_units(o.data->'units') e where e.unit_id=s.unit_id));
  if o.status<>'completed' or coalesce(o.data->>'paid','false')<>'true' then return; end if;
  if lower(coalesce(o.receipt->>'payment',o.data->>'paymentMethod','')) not in ('cash','gcash','pay-later','split') then return; end if;
  if exists(select 1 from public.kbr_payment_accounts a where a.order_id=p_order and (a.cancelled or a.balance>0)) then return; end if;
  if lower(coalesce(o.receipt->>'payment',o.data->>'paymentMethod','')) in ('pay-later','split')
     and not exists(select 1 from public.kbr_payment_accounts a where a.order_id=p_order and not a.cancelled and a.balance=0) then return; end if;
  select customer_user_id into uid from public.kbr_qr_order_links where order_id=p_order;
  if o.data->>'source'='online' then
    select customer_user_id into online_uid from public.kbr_online_orders where id=p_order;
    if uid is not null and online_uid is distinct from uid then return; end if;
    uid:=online_uid;
  end if;
  if uid is null then return; end if;
  issued:=kbr_stamp_private.ensure_identity(uid);
  -- If a previously redeemed card loses a stamp, stop further awards/redeeming
  -- until an owner-approved debt/adjustment workflow is implemented.
  if exists(select 1 from kbr_stamp_private.cards c where c.user_id=uid and c.redeemed_at is not null
    and (select count(*) from kbr_stamp_private.stamps s where s.card_id=c.id and s.revoked_at is null)<9) then
    return;
  end if;
  for unit in select e.unit_id from kbr_stamp_private.eligible_units(o.data->'units') e order by e.unit_id loop
    if exists(select 1 from kbr_stamp_private.stamps s where s.order_id=p_order and s.unit_id=unit) then continue; end if;
    select c.id into card from kbr_stamp_private.cards c where c.user_id=uid and c.redeemed_at is null
      and c.expires_at>ts and (select count(*) from kbr_stamp_private.stamps s where s.card_id=c.id and s.revoked_at is null)<9
      order by c.started_at,c.id limit 1;
    if card is null then
      insert into kbr_stamp_private.cards(user_id,started_at,expires_at) values(uid,ts,kbr_stamp_private.expires(ts)) returning id into card;
    end if;
    insert into kbr_stamp_private.stamps(order_id,unit_id,user_id,card_id,awarded_at) values(p_order,unit,uid,card,ts);
  end loop;
end $$;
-- Hook after the existing POS completion/settlement, link and online claim paths.
-- These return immediately with the launch flag NULL.
create function kbr_stamp_private.after_order() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform kbr_stamp_private.reconcile(new.id); return new; end $$;
create function kbr_stamp_private.after_link() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform kbr_stamp_private.reconcile(new.order_id); return new; end $$;
create function kbr_stamp_private.after_online() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform kbr_stamp_private.reconcile(coalesce(new.pos_order_id,new.id)); return new; end $$;
create trigger zz_kbr_stamp_order after insert or update on public.kbr_orders
for each row when(new.status in ('completed','cancelled'))
execute function kbr_stamp_private.after_order();
create trigger zz_kbr_stamp_link after insert or update on public.kbr_qr_order_links
for each row execute function kbr_stamp_private.after_link();
create trigger zz_kbr_stamp_online after update of customer_user_id on public.kbr_online_orders
for each row when(old.customer_user_id is distinct from new.customer_user_id)
execute function kbr_stamp_private.after_online();
revoke all on all functions in schema kbr_stamp_private from public,anon,authenticated;
commit;
