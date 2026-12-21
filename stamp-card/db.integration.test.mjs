import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// Real PostgreSQL engine compiled to WASM, using synthetic rows and minimal
// KBR table/RPC fixtures. No network, auth credentials, or production writes.
const db = new PGlite();
const A='10000000-0000-4000-8000-000000000001', B='10000000-0000-4000-8000-000000000002';
const STAFF='10000000-0000-4000-8000-000000000003', TEMP='10000000-0000-4000-8000-000000000004';
let orderNo=0;
const sql = s=>db.exec(s);
const rows = async (s,args=[]) => (await db.query(s,args)).rows;
const one = async(s,args=[]) => (await rows(s,args))[0];
async function as(id, fn, role='authenticated') {
  await sql('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id||'']);
  await sql('set role '+role);
  try { return await fn(); } finally { await sql('reset role'); }
}
const snapshot=id=>as(id,async()=> (await one('select public.kbr_stamp_card_snapshot() result')).result);
const active = async uid=>Number((await one('select count(*) n from kbr_stamp_private.stamps where user_id=$1 and revoked_at is null',[uid])).n);
const points = async uid=>Number((await one('select points_balance p from public.kbr_customer_profiles where user_id=$1',[uid])).p);
function drinks(n, opts={}) {return Array.from({length:n},(_,i)=>({uid:'unit-'+(i+1),category:'Coffee Series',price:99,...opts}));}
async function order(uid, units, options={}) {
  const no=++orderNo, id='20000000-0000-4000-8000-'+String(no).padStart(12,'0');
  const {payment='cash',status='open',paid=true,source='pos',old=false,linked=true,onlineUid=uid}=options;
  const data={units,paid,paymentMethod:payment,source};
  await db.query('insert into public.kbr_orders(id,order_number,data,status,receipt,created_at) values($1,$2,$3,$4,$5,now()-($6::int * interval \'1 day\'))',
    [id,no,data,status,{payment},old?2:0]);
  if(source==='online')await db.query('insert into public.kbr_online_orders values($1,$1,$2)',[id,onlineUid]);
  if(linked&&uid)await db.query('insert into public.kbr_qr_order_links values($1,$2)',[id,uid]);
  return {id,no};
}
const complete=o=>db.query("update public.kbr_orders set status='completed' where id=$1",[o.id]);
const revoke=o=>db.query("update public.kbr_orders set status='cancelled' where id=$1",[o.id]);
const repeat=o=>db.query('update public.kbr_orders set data=data where id=$1',[o.id]);
const setup = (async()=>{
 await sql(`
  create role anon; create role authenticated; create schema auth;
  create table auth.users(id uuid primary key,raw_app_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid$$;
  grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;
  create table public.kbr_customer_profiles(user_id uuid primary key,display_name text default 'Synthetic customer',points_balance bigint not null default 1250);
  create table public.kbr_staff(user_id uuid primary key,role text);
  create function public.kbr_role() returns text language sql stable security definer set search_path='' as $$ select role from public.kbr_staff where user_id=auth.uid() $$;
  create table public.kbr_orders(id uuid primary key,order_number bigint not null unique,data jsonb not null,status text not null,receipt jsonb,created_at timestamptz not null default now());
  create table public.kbr_qr_order_links(order_id uuid primary key references public.kbr_orders,customer_user_id uuid not null references public.kbr_customer_profiles);
  create table public.kbr_online_orders(id uuid primary key,pos_order_id uuid references public.kbr_orders,customer_user_id uuid references public.kbr_customer_profiles);
  create table public.kbr_payment_accounts(order_id uuid primary key references public.kbr_orders,balance numeric not null,cancelled boolean not null default false);
  -- Fixture for the existing legacy POS RPC, not a copy or a test of the full production RPC.
  create function public.kbr_link_customer_qr_to_order(p_order_number bigint,p_qr text) returns jsonb language plpgsql security definer set search_path='' as $$
  declare uid uuid; oid uuid; prior uuid; begin
    if coalesce(public.kbr_role(),'') not in ('owner','operator') then raise exception 'Staff required';end if;
    uid:=substring(p_qr from 14)::uuid;
    select id into strict oid from public.kbr_orders where order_number=p_order_number;
    select customer_user_id into prior from public.kbr_qr_order_links where order_id=oid;
    if prior is not null and prior<>uid then raise exception 'Already linked';end if;
    insert into public.kbr_qr_order_links values(oid,uid) on conflict do nothing;
    return jsonb_build_object('status','linked','customerName','Synthetic customer');
  end $$;
 `);
 for(const id of [A,B,STAFF,TEMP]) await db.query('insert into auth.users values($1,$2)',[id,id===TEMP?{kbr_temporary_password:true}:{}]);
 for(const id of [A,B,TEMP])await db.query('insert into public.kbr_customer_profiles(user_id) values($1)',[id]);
 await db.query("insert into public.kbr_staff values($1,'operator')",[STAFF]);
 await sql(await readFile(new URL('./001-foundation.sql',import.meta.url),'utf8'));
})();
after(async()=>{await db.close()});
test('database integration — staged schema and synthetic receipt lifecycle',async t=>{
 await setup;
 await t.test('SQL regression: expiry, category filter, privileges and disabled launch',async()=>{
   await sql(await readFile(new URL('./002-regression.sql',import.meta.url),'utf8'));
 });
 let a,b;
 await t.test('separate permanent random identity; customer scoping and unchanged points',async()=>{
   a=await snapshot(A);b=await snapshot(B);
   assert.match(a.payload,/^KBR-CARD:[0-9a-f-]{36}$/);
   assert.notEqual(a.payload,'KBR-CARD:'+A);
   assert.notEqual(a.payload,b.payload);
   assert.equal((await snapshot(A)).payload,a.payload);
   assert.equal(a.enabled,false);assert.equal(a.cards.length,0);assert.equal(await points(A),1250);
 });
 await t.test('anonymous calls, raw ledger access, temporary password and customer scanner access denied',async()=>{
   await assert.rejects(as('',()=>one('select public.kbr_stamp_card_snapshot()'),'anon'),/permission denied/);
   await assert.rejects(as(A,()=>one('select * from kbr_stamp_private.identities')),/permission denied/);
   await assert.rejects(snapshot(TEMP),/permanent password required/);
   await assert.rejects(as(A,()=>one('select public.kbr_link_stamp_card(1,$1)',[b.payload])),/Staff login required/);
 });
 await t.test('disabled launch awards zero stamps',async()=>{
   const o=await order(A,drinks(2));await complete(o);assert.equal(await active(A),0);
 });
 await sql("update kbr_stamp_private.settings set launch_at=now()-interval '1 day'");
 await t.test('pre-launch order excluded',async()=>{
   const o=await order(A,drinks(3),{old:true});await complete(o);assert.equal(await active(A),0);
 });
 let first;
 await t.test('nine paid drinks unlock one card; 10th and subsequent drinks carry over',async()=>{
   first=await order(A,drinks(9));await complete(first);
   assert.equal(await active(A),9);
   const extra=await order(A,drinks(2));await complete(extra);
   let s=await snapshot(A);assert.deepEqual(s.cards.map(x=>Number(x.stamps)).sort((a,b)=>a-b),[2,9]);
   assert.equal((await snapshot(B)).cards.length,0);
   assert.equal(await points(A),1250);
 });
 await t.test('idempotent repeat completion, duplicate unit ID',async()=>{
   await repeat(first);assert.equal(await active(A),11);
   const units=drinks(2);units[1].uid=units[0].uid;
   const o=await order(A,units);await complete(o);assert.equal(await active(A),12);
 });
 await t.test('discounted promo drinks count; food, points, free, cancelled items do not',async()=>{
   const o=await order(A,[
     ...drinks(2,{category:'Frappe & Smoothies',discountPercent:40}),
     {uid:'food',category:'Snackies',food:true,price:50},
     {uid:'ice',category:'Ice Cream',price:30},
     {uid:'free',category:'Coffee Series',price:99,discountPercent:100},
     {uid:'points',category:'Coffee Series',price:99,paidByPoints:true},
     {uid:'stamp',category:'Coffee Series',price:99,paidByStamp:true},
     {uid:'cancelled',category:'Coffee Series',price:99,cancelled:true}
   ]);
   await complete(o);assert.equal(await active(A),14);
 });
 await t.test('pending and partial Pay Later do not earn; final settlement earns once',async()=>{
   const o=await order(A,drinks(2),{payment:'pay-later'});
   await db.query('insert into public.kbr_payment_accounts values($1,198,false)',[o.id]);
   await complete(o);assert.equal(await active(A),14);
   await db.query('update public.kbr_payment_accounts set balance=99 where order_id=$1',[o.id]);await repeat(o);assert.equal(await active(A),14);
   await db.query('update public.kbr_payment_accounts set balance=0 where order_id=$1',[o.id]);await repeat(o);assert.equal(await active(A),16);
   await repeat(o);assert.equal(await active(A),16);
 });
 await t.test('unpaid and complimentary orders cannot earn',async()=>{
   const unpaid=await order(A,drinks(1),{paid:false});await complete(unpaid);
   const comp=await order(A,drinks(1),{payment:'barista-drink'});await complete(comp);
   assert.equal(await active(A),16);
 });
 await t.test('full cancellation and cancelled individual unit reverse stamps exactly once',async()=>{
   const o=await order(A,drinks(2));await complete(o);assert.equal(await active(A),18);
   await db.query("update public.kbr_orders set data=jsonb_set(data,'{units,0,cancelled}','true') where id=$1",[o.id]);assert.equal(await active(A),17);
   await revoke(o);assert.equal(await active(A),16);
   await repeat(o);assert.equal(await active(A),16);
 });
 await t.test('new QR resolves existing customer through authorized staff only',async()=>{
   const o=await order(null,drinks(1),{linked:false});await complete(o);
   await as(STAFF,()=>one('select public.kbr_link_stamp_card($1,$2)',[o.no,b.payload]));
   assert.equal(await active(B),1);
   await as(STAFF,()=>one('select public.kbr_link_stamp_card($1,$2)',[o.no,b.payload]));
   assert.equal(await active(B),1);
   await assert.rejects(as(STAFF,()=>one('select public.kbr_link_stamp_card($1,$2)',[o.no,a.payload])),/Already linked/);
   await assert.rejects(as(STAFF,()=>one('select public.kbr_link_stamp_card($1,$2)',[o.no,'KBR-CUSTOMER:'+B])),/Invalid KBR card/);
 });
 await t.test('online signed-in purchase and guest claim; no duplicate earning',async()=>{
   const o=await order(B,drinks(2),{source:'online',linked:false});await complete(o);assert.equal(await active(B),3);
   const guest=await order(null,drinks(2),{source:'online',linked:false,onlineUid:null});await complete(guest);
   assert.equal(await active(B),3);
   await db.query('update public.kbr_online_orders set customer_user_id=$1 where id=$2',[B,guest.id]);assert.equal(await active(B),5);
   await repeat(guest);assert.equal(await active(B),5);
 });
 await t.test('split-payment balance must exist and be zero',async()=>{
   const o=await order(B,drinks(1),{payment:'split'});await complete(o);
   assert.equal(await active(B),5);
   await db.query('insert into public.kbr_payment_accounts values($1,50,false)',[o.id]);
   await repeat(o);assert.equal(await active(B),5);
   await db.query('update public.kbr_payment_accounts set balance=0 where order_id=$1',[o.id]);
   await repeat(o);assert.equal(await active(B),6);
 });
 await t.test('online order linked to a different customer does not award',async()=>{
   const o=await order(B,drinks(2),{source:'online',onlineUid:A});await complete(o);
   assert.equal(await active(A),16);assert.equal(await active(B),6);
 });
 await t.test('invalid currency, missing unit ID and zero price fail closed',async()=>{
   const o=await order(B,[{uid:'malformed',category:'Coffee Series',price:'invalid'},
      {uid:'zero',category:'Coffee Series',price:0},
      {category:'Coffee Series',price:99}]);
   await complete(o);assert.equal(await active(B),6);
 });
 await t.test('expired card hidden; next stamp starts a fresh six-month card',async()=>{
   await db.query("update kbr_stamp_private.cards set started_at=now()-interval '7 months', expires_at=now()-interval '1 second' where user_id=$1",[B]);
   assert.equal((await snapshot(B)).cards.length,0);
   const o=await order(B,drinks(1));await complete(o);
   const s=await snapshot(B);assert.equal(s.cards.length,1);assert.equal(Number(s.cards[0].stamps),1);
 });
});


test('membership number is stable, independent and staff lookup resolves the same QR',async()=>{
 await setup;
 const a=await snapshot(A),b=await snapshot(B);
 assert.match(a.membershipNumber,/^8\d{11}$/);assert.notEqual(a.membershipNumber,b.membershipNumber);
 assert.equal((await snapshot(A)).membershipNumber,a.membershipNumber);
 const lookup=id=>as(id,async()=>(await one('select public.kbr_lookup_customer_by_membership($1) result',[a.membershipNumber])).result);
 assert.equal((await lookup(STAFF)).customerCode,a.payload);
 await assert.rejects(()=>lookup(B),/Staff login required/);
 await assert.rejects(()=>as(null,()=>db.query('select public.kbr_lookup_customer_by_membership($1)',[a.membershipNumber]),'anon'));
});
