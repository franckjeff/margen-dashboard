-- Undoes 20261217140000_order_discount.sql: orders lose their discounts; the price before shipping is unchanged.
drop trigger order_prices_discount on public.order_prices;
drop function private.tidy_order_discount();
alter table public.order_prices drop column discount, drop constraint order_prices_one_discount,
  drop column discount_percent, drop column discount_amount, drop column discount_reason;

create or replace function public.price_order(order_id uuid) returns void language plpgsql security definer set search_path = '' as $$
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
    update public.order_prices p set design_fee = null, shipping_cost = null where p.order_id = price_order.order_id;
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
$$;

create or replace function private.log_order_price_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  changes jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' or old.subtotal is distinct from new.subtotal or old.priced_at is distinct from new.priced_at then
    changes := changes || jsonb_build_object('price', jsonb_build_object(
      'from', case when tg_op = 'UPDATE' then to_jsonb(old.subtotal) end, 'to', to_jsonb(new.subtotal)));
  end if;
  if (case when tg_op = 'UPDATE' then old.shipping_cost end) is distinct from new.shipping_cost then
    changes := changes || jsonb_build_object('shipping_cost', jsonb_build_object(
      'from', case when tg_op = 'UPDATE' then to_jsonb(old.shipping_cost) end, 'to', to_jsonb(new.shipping_cost)));
  end if;
  if (case when tg_op = 'UPDATE' then old.design_fee end) is distinct from new.design_fee then
    changes := changes || jsonb_build_object('design_fee', jsonb_build_object(
      'from', case when tg_op = 'UPDATE' then to_jsonb(old.design_fee) end, 'to', to_jsonb(new.design_fee)));
  end if;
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
$$;

delete from supabase_migrations.schema_migrations where version = '20261217140000';
