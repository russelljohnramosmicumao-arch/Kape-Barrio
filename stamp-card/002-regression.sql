-- Run against a disposable database AFTER 001-foundation.sql; no real customer data.
begin;
do $$
declare n integer;
begin
 if kbr_stamp_private.expires('2026-12-31 15:00+08') <> '2027-06-30 15:00+08'::timestamptz then
   raise exception 'calendar-month expiry regression';
 end if;
 select count(*) into n from kbr_stamp_private.eligible_units('[
  {"uid":"promo1","category":"Frappe & Smoothies","price":85,"discountPercent":20},
  {"uid":"promo2","category":"Frappe & Smoothies","price":85},
  {"uid":"soda","category":"Soda","price":49},
  {"uid":"float","category":"Floats","price":59},
  {"uid":"fries","category":"Snackies","food":true,"price":99},
  {"uid":"ice","category":"Ice Cream","price":39},
  {"uid":"free","category":"Coffee Series","price":100,"discountPercent":100},
  {"uid":"points","category":"Coffee Series","price":100,"paidByPoints":true},
  {"uid":"stamp","category":"Coffee Series","price":100,"paidByStamp":true},
  {"uid":"cancelled","category":"Coffee Series","price":100,"cancelled":true},
  {"uid":"promo1","category":"Frappe & Smoothies","price":85}
 ]'::jsonb);
 if n<>4 then raise exception 'eligibility or deduplication regression: %',n; end if;
 if has_function_privilege('anon','public.kbr_stamp_card_snapshot()','EXECUTE') then raise exception 'anonymous card access';end if;
 if has_function_privilege('anon','public.kbr_link_stamp_card(bigint,text)','EXECUTE') then raise exception 'anonymous scan access';end if;
 if has_schema_privilege('authenticated','kbr_stamp_private','USAGE') then raise exception 'private schema exposed';end if;
 if exists(select 1 from kbr_stamp_private.settings where launch_at is not null) then raise exception 'launch must remain disabled';end if;
end $$;
rollback;
