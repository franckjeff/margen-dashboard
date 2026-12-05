-- A design fee: an extra charged once per order rather than per piece, $200 by default, which admins change on the
-- Prices page. Every order's price includes it, and admins can set a different fee on one order (e.g. 0 to waive it).
-- - price_extras.per_order: the extra is charged once per order (Design), not per piece.
-- - order_prices.design_fee: an order's own design fee; null uses the Prices page's. Pricing the order again keeps it.
-- - set_order_design_fee: sets an order's design fee and updates its saved price, without pricing the rest again.
-- A quote's per-order extra is a row like the others, with per_order true, pieces 1 and the fee as its price.
--
-- To undo: supabase/rollbacks/20261205140000_design_fee_rollback.sql.

alter table public.price_extras add column per_order boolean not null default false;
alter table public.price_extras drop constraint price_extras_code_check;
alter table public.price_extras add constraint price_extras_code_check check (code in ('hi_vis', 'heavyweight', 'name_print', 'design'));
insert into public.price_extras (code, label, unit_price, per_order) values ('design', 'Design', 200, true);

alter table public.order_prices add column design_fee numeric(10, 2) check (design_fee >= 0);

-- The price of lines with these options, as before, now with the design fee: the order's own when given, else the
-- Prices page's. Charged once, on any order with pieces.
drop function private.price_quote(jsonb, boolean, boolean);
create function private.price_quote(lines jsonb, hi_vis boolean, heavyweight boolean, design_fee numeric default null)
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

  -- Per-piece extras on the pieces they apply to; the design fee once per order.
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'code', e.code, 'label', e.label, 'pieces', c.pieces, 'unit_price', c.price, 'total', round(c.price * c.pieces, 2), 'per_order', e.per_order
    ) order by c.n), '[]'::jsonb),
    coalesce(sum(round(c.price * c.pieces, 2)), 0)
  into extras, extras_total
  from public.price_extras e
  cross join lateral (
    select
      case e.code when 'hi_vis' then 1 when 'heavyweight' then 2 when 'name_print' then 3 else 4 end n,
      case
        when e.per_order then case when total_pieces > 0 then 1 else 0 end
        when e.code = 'hi_vis' then case when coalesce(hi_vis, false) then total_pieces else 0 end
        when e.code = 'heavyweight' then case when coalesce(heavyweight, false) then total_pieces else 0 end
        when e.code = 'name_print' then named
        else 0
      end pieces,
      case when e.code = 'design' then coalesce(design_fee, e.unit_price) else e.unit_price end price
  ) c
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

revoke all on function private.price_quote(jsonb, boolean, boolean, numeric) from public, anon, authenticated;

-- Pricing an order again keeps its own design fee.
create or replace function public.price_order(order_id uuid)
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
    o.hi_vis, o.heavyweight,
    (select p.design_fee from public.order_prices p where p.order_id = o.id))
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

-- Sets an order's own design fee (null: back to the Prices page's) and changes the design row of its saved price,
-- and its total, to match. The rest of the price stays as it was priced. Admins only.
create function public.set_order_design_fee(order_id uuid, fee numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  design public.price_extras;
  q jsonb;
  charged numeric;
  extras jsonb;
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can change the design fee.' using errcode = '42501';
  end if;
  if fee < 0 then
    raise exception 'The design fee can''t be less than 0.';
  end if;
  if not exists (select 1 from public.orders o where o.id = set_order_design_fee.order_id) then
    raise exception 'This order doesn''t exist.';
  end if;

  insert into public.order_prices (order_id, design_fee)
  values (set_order_design_fee.order_id, fee)
  on conflict on constraint order_prices_pkey do update set design_fee = excluded.design_fee;

  select p.quote into q from public.order_prices p where p.order_id = set_order_design_fee.order_id;
  select * into design from public.price_extras e where e.code = 'design';
  if q is null or design is null or coalesce((q->>'pieces')::integer, 0) = 0 then
    return;
  end if;

  charged := coalesce(fee, design.unit_price);
  select coalesce(jsonb_agg(e), '[]'::jsonb) into extras
  from jsonb_array_elements(q->'extras') e where e->>'code' <> 'design';
  extras := extras || jsonb_build_array(jsonb_build_object(
    'code', 'design', 'label', coalesce((select e->>'label' from jsonb_array_elements(q->'extras') e where e->>'code' = 'design'), design.label),
    'pieces', 1, 'unit_price', charged, 'total', charged, 'per_order', true));
  q := jsonb_set(q, '{extras}', extras);
  if q->>'total' is not null then
    q := jsonb_set(q, '{total}', to_jsonb(
      coalesce((select sum((s->>'total')::numeric) from jsonb_array_elements(q->'styles') s), 0)
      + coalesce((select sum((e->>'total')::numeric) from jsonb_array_elements(q->'extras') e), 0)));
  end if;
  update public.order_prices p set quote = q, subtotal = (q->>'total')::numeric where p.order_id = set_order_design_fee.order_id;
end;
$$;

revoke execute on function public.set_order_design_fee(uuid, numeric) from public, anon;
grant execute on function public.set_order_design_fee(uuid, numeric) to authenticated;

-- The order's history also shows its own design fee changing.
create or replace function private.log_order_price_event()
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
  if (case when tg_op = 'UPDATE' then old.design_fee end) is distinct from new.design_fee then
    changes := changes || jsonb_build_object('design_fee', jsonb_build_object(
      'from', case when tg_op = 'UPDATE' then to_jsonb(old.design_fee) end, 'to', to_jsonb(new.design_fee)));
  end if;
  -- An insert with nothing priced yet (only an own design fee or shipping) has no price to show.
  if tg_op = 'INSERT' and new.subtotal is null then
    changes := changes - 'price';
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
