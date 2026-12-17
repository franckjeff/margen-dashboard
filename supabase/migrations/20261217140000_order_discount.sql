-- A discount on an order: an admin takes a percentage or an amount off the order's price before shipping, with an
-- optional reason. The order's club sees it as a Discount line. The items keep their list prices: subtotal stays the
-- price before the discount, and discount is worked out from it, so pricing the order again keeps the discount.

alter table public.order_prices
  add column discount_percent numeric(5,2) check (discount_percent > 0 and discount_percent <= 100),
  add column discount_amount numeric(10,2) check (discount_amount > 0),
  add column discount_reason text check (char_length(discount_reason) <= 200),
  add constraint order_prices_one_discount check (discount_percent is null or discount_amount is null),
  -- What comes off, in the order's currency: never more than the price itself; null while the order isn't priced.
  add column discount numeric(10,2) generated always as (
    case
      when subtotal is null then null
      when discount_percent is not null then round(subtotal * discount_percent / 100, 2)
      when discount_amount is not null then least(discount_amount, subtotal)
      else 0
    end) stored;

-- A reason only goes with a discount.
create function private.tidy_order_discount() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.discount_percent is null and new.discount_amount is null then
    new.discount_reason := null;
  else
    new.discount_reason := nullif(btrim(new.discount_reason), '');
  end if;
  return new;
end;
$$;
create trigger order_prices_discount before insert or update on public.order_prices
  for each row execute function private.tidy_order_discount();

-- Pricing an order in another currency also clears an amount off, which was in the old currency; a percentage stays.
create or replace function public.price_order(order_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  q jsonb;
  cur text;
  was text := (select p.currency from public.order_prices p where p.order_id = price_order.order_id);
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can price orders.' using errcode = '42501';
  end if;
  select private.organization_currency(o.organization_id) into cur from public.orders o where o.id = price_order.order_id;
  if cur is null then
    raise exception 'This order doesn''t exist.';
  end if;
  if was is not null and was <> cur then
    update public.order_prices p set design_fee = null, shipping_cost = null, discount_amount = null
      where p.order_id = price_order.order_id;
  end if;
  select private.price_quote(
    coalesce((select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'quantity', l.quantity, 'custom_name', l.custom_name))
              from public.order_items l where l.order_id = o.id), '[]'::jsonb),
    o.hi_vis, o.heavyweight,
    (select p.design_fee from public.order_prices p where p.order_id = o.id),
    cur)
  into q
  from public.orders o where o.id = price_order.order_id;
  insert into public.order_prices (order_id, quote, subtotal, priced_at, currency)
  values (price_order.order_id, q, (q->>'total')::numeric, now(), cur)
  on conflict on constraint order_prices_pkey do update
    set quote = excluded.quote, subtotal = excluded.subtotal, priced_at = excluded.priced_at, currency = excluded.currency, updated_at = now();
end;
$function$;

-- The order's history also records the discount and its reason.
create or replace function private.log_order_price_event()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  changes jsonb := '{}'::jsonb;
  f text;
begin
  if tg_op = 'INSERT' or old.subtotal is distinct from new.subtotal or old.priced_at is distinct from new.priced_at then
    changes := changes || jsonb_build_object('price', jsonb_build_object(
      'from', case when tg_op = 'UPDATE' then to_jsonb(old.subtotal) end, 'to', to_jsonb(new.subtotal)));
  end if;
  foreach f in array array['shipping_cost', 'design_fee', 'discount_percent', 'discount_amount', 'discount_reason'] loop
    if (case when tg_op = 'UPDATE' then to_jsonb(old) -> f end) is distinct from (to_jsonb(new) -> f)
       and not (tg_op = 'INSERT' and to_jsonb(new) -> f = 'null'::jsonb) then
      changes := changes || jsonb_build_object(f, jsonb_build_object(
        'from', case when tg_op = 'UPDATE' then to_jsonb(old) -> f end, 'to', to_jsonb(new) -> f));
    end if;
  end loop;
  if tg_op = 'INSERT' and new.subtotal is null then
    changes := changes - 'price';
  end if;
  if changes = '{}'::jsonb then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.currency is distinct from new.currency then
    changes := changes || jsonb_build_object('currency', jsonb_build_object('from', old.currency, 'to', new.currency));
  else
    changes := changes || jsonb_build_object('currency', jsonb_build_object('from', new.currency, 'to', new.currency));
  end if;
  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  select o.id, o.margen_order_id, 'updated', changes, (select id from public.profiles where id = (select auth.uid()))
  from public.orders o where o.id = new.order_id;
  return null;
end;
$function$;
