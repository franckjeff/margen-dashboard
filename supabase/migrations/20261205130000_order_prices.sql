-- Prices saved on order requests and orders, and the shipping cost admins add later.
--
-- The price an order was sold at mustn't change when the price table does, so it's saved as it was worked out:
-- - Each order request is priced by the database as it arrives, from its lines and options at that day's prices
--   (order_requests.quote). The app shows the club the same price as they fill in the form, but the saved one is
--   worked out here, so it can't be sent with a different price.
-- - Turning a request into an order keeps the request's price (order_prices, priced on the day it was sent).
-- - Orders added another way, or whose items or options changed after being priced, are priced again by an admin at
--   that day's prices (price_order).
-- - Admins add the shipping cost once it's known (order_prices.shipping_cost).
--
-- A quote holds what the app shows: { pieces, styles: [{ group: { id, name, min_quantity }, pieces, tier_from,
-- unit_price, total, below_minimum }], extras: [{ code, label, pieces, unit_price, total }], unpriced_pieces, total,
-- options: { hi_vis, heavyweight } }, as src/features/prices/pricing.ts works it out. total is null when part of the
-- order has no price (an item without a style).
--
-- Prices are in their own table so factories, who read their orders, never see them: admins see and change them;
-- clubs read their own orders' prices. Changes to an order's price or shipping show in its history.
--
-- To undo: supabase/rollbacks/20261205130000_order_prices_rollback.sql.

alter table public.order_requests add column quote jsonb;

create table public.order_prices (
  order_id uuid primary key references public.orders(id) on delete cascade,
  quote jsonb,
  -- The quote's total, kept as a number for reports.
  subtotal numeric(10, 2),
  priced_at timestamptz,
  shipping_cost numeric(10, 2) check (shipping_cost >= 0),
  updated_at timestamptz not null default now()
);

alter table public.order_prices enable row level security;
revoke all on public.order_prices from anon;

create policy "Admins have full access to order prices" on public.order_prices
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Club users read their organization's order prices" on public.order_prices
  for select to authenticated using (exists (
    select 1 from public.orders o
    where o.id = order_prices.order_id and o.organization_id = (select private.my_organization())
  ));

-- Order lines as the price is worked out from them: lines without a quantity don't count.
create function private.quote_lines(lines jsonb)
returns table (item_id uuid, quantity integer, custom_name text)
language sql
immutable
set search_path = ''
as $$
  select (l->>'item_id')::uuid, (l->>'quantity')::integer, nullif(btrim(coalesce(l->>'custom_name', '')), '')
  from jsonb_array_elements(lines) l
  where coalesce((l->>'quantity')::integer, 0) > 0;
$$;

-- What lines [{ item_id, quantity, custom_name }] with these options cost at today's prices: the same rules as
-- pricing.ts. The tier of every style is picked by the pieces in the whole order (the highest tier it reaches, or the
-- first); extras are per piece.
create function private.price_quote(lines jsonb, hi_vis boolean, heavyweight boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  total_pieces integer;
  named integer;
  unpriced integer;
  styles jsonb;
  extras jsonb;
  style_total numeric;
  style_missing boolean;
  extras_total numeric;
begin
  select coalesce(sum(l.quantity), 0), coalesce(sum(l.quantity) filter (where l.custom_name is not null), 0)
  into total_pieces, named
  from private.quote_lines(lines) l;

  select coalesce(sum(l.quantity), 0) into unpriced
  from private.quote_lines(lines) l
  left join public.items i on i.id = l.item_id
  left join public.price_groups g on g.id = i.price_group_id
  where g.id is null;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'group', jsonb_build_object('id', g.id, 'name', g.name, 'min_quantity', g.min_quantity),
      'pieces', s.pieces,
      'tier_from', t.min_quantity,
      'unit_price', t.unit_price,
      'total', round(t.unit_price * s.pieces, 2),
      'below_minimum', s.pieces < g.min_quantity
    ) order by g.name), '[]'::jsonb),
    sum(round(t.unit_price * s.pieces, 2)),
    bool_or(t.unit_price is null)
  into styles, style_total, style_missing
  from (
    select i.price_group_id, sum(l.quantity) pieces
    from private.quote_lines(lines) l
    join public.items i on i.id = l.item_id
    group by i.price_group_id
  ) s
  join public.price_groups g on g.id = s.price_group_id
  left join lateral (
    select t.min_quantity, t.unit_price
    from public.price_tiers t
    where t.price_group_id = g.id
    order by t.min_quantity <= total_pieces desc,
      case when t.min_quantity <= total_pieces then -t.min_quantity else t.min_quantity end
    limit 1
  ) t on true;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'code', e.code, 'label', e.label, 'pieces', c.pieces, 'unit_price', e.unit_price, 'total', round(e.unit_price * c.pieces, 2)
    ) order by c.n), '[]'::jsonb),
    coalesce(sum(round(e.unit_price * c.pieces, 2)), 0)
  into extras, extras_total
  from (values
    (1, 'hi_vis', case when coalesce(hi_vis, false) then total_pieces else 0 end),
    (2, 'heavyweight', case when coalesce(heavyweight, false) then total_pieces else 0 end),
    (3, 'name_print', named)
  ) c (n, code, pieces)
  join public.price_extras e on e.code = c.code
  where c.pieces > 0;

  return jsonb_build_object(
    'pieces', total_pieces,
    'styles', styles,
    'extras', extras,
    'unpriced_pieces', unpriced,
    'total', case when unpriced = 0 and not coalesce(style_missing, false) then coalesce(style_total, 0) + extras_total end,
    'options', jsonb_build_object('hi_vis', coalesce(hi_vis, false), 'heavyweight', coalesce(heavyweight, false))
  );
end;
$$;

revoke all on function private.quote_lines(jsonb) from public, anon, authenticated;
revoke all on function private.price_quote(jsonb, boolean, boolean) from public, anon, authenticated;

-- A request is priced once its lines are in (they're added after it, in the same request).
create function private.price_order_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.order_requests r
  set quote = private.price_quote(
    (select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'quantity', l.quantity, 'custom_name', l.custom_name))
     from public.order_request_lines l where l.request_id = r.id),
    r.hi_vis, r.heavyweight)
  where r.id in (select distinct request_id from new_lines);
  return null;
end;
$$;

revoke all on function private.price_order_requests() from public, anon, authenticated;

create trigger order_request_lines_price
  after insert on public.order_request_lines
  referencing new table as new_lines
  for each statement execute function private.price_order_requests();

-- A request turned into an order gives the order its price, as worked out the day it was sent.
create function private.keep_request_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.order_id is not null and old.order_id is distinct from new.order_id and new.quote is not null then
    insert into public.order_prices (order_id, quote, subtotal, priced_at)
    values (new.order_id, new.quote, (new.quote->>'total')::numeric, new.created_at)
    on conflict (order_id) do update set quote = excluded.quote, subtotal = excluded.subtotal, priced_at = excluded.priced_at, updated_at = now();
  end if;
  return null;
end;
$$;

revoke all on function private.keep_request_price() from public, anon, authenticated;

create trigger order_requests_keep_price
  after update of order_id on public.order_requests
  for each row execute function private.keep_request_price();

-- Prices an order again from its items and options at today's prices, keeping its shipping cost. Admins only (it
-- runs with the database's rights to work the price out, so it checks that first).
create function public.price_order(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q jsonb;
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can price orders.' using errcode = '42501';
  end if;
  select private.price_quote(
    coalesce((select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'quantity', l.quantity, 'custom_name', l.custom_name))
              from public.order_items l where l.order_id = o.id), '[]'::jsonb),
    o.hi_vis, o.heavyweight)
  into q
  from public.orders o where o.id = price_order.order_id;
  if q is null then
    raise exception 'This order doesn''t exist.';
  end if;
  insert into public.order_prices (order_id, quote, subtotal, priced_at)
  values (price_order.order_id, q, (q->>'total')::numeric, now())
  on conflict on constraint order_prices_pkey do update
    set quote = excluded.quote, subtotal = excluded.subtotal, priced_at = excluded.priced_at, updated_at = now();
end;
$$;

revoke execute on function public.price_order(uuid) from public, anon;
grant execute on function public.price_order(uuid) to authenticated;

-- The order's history shows its price and shipping cost changing.
create function private.log_order_price_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  if changes = '{}'::jsonb then
    return null;
  end if;
  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  select o.id, o.margen_order_id, 'updated', changes, (select id from public.profiles where id = (select auth.uid()))
  from public.orders o where o.id = new.order_id;
  return null;
end;
$$;

revoke all on function private.log_order_price_event() from public, anon, authenticated;

create trigger order_prices_audit
  after insert or update on public.order_prices
  for each row execute function private.log_order_price_event();

-- Keeps updated_at current when admins change the shipping cost directly.
create function private.touch_order_price()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.touch_order_price() from public, anon, authenticated;

create trigger order_prices_touch
  before update on public.order_prices
  for each row execute function private.touch_order_price();
