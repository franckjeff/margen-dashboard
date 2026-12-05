-- Rolls back 20261205140000_design_fee.sql: no design fee. Revert the app commit first: it asks for it. Prices
-- already saved keep their design row until they're priced again. Run it before the order prices rollback.
begin;
drop function if exists public.set_order_design_fee(uuid, numeric);
drop function if exists private.price_quote(jsonb, boolean, boolean, numeric);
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
revoke all on function private.price_quote(jsonb, boolean, boolean) from public, anon, authenticated;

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
  if changes = '{}'::jsonb then
    return null;
  end if;
  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  select o.id, o.margen_order_id, 'updated', changes, (select id from public.profiles where id = (select auth.uid()))
  from public.orders o where o.id = new.order_id;
  return null;
end;
$$;

alter table public.order_prices drop column if exists design_fee;
delete from public.price_extras where code = 'design';
alter table public.price_extras drop constraint price_extras_code_check;
alter table public.price_extras add constraint price_extras_code_check check (code in ('hi_vis', 'heavyweight', 'name_print'));
alter table public.price_extras drop column if exists per_order;
delete from supabase_migrations.schema_migrations where version = '20261205140000';
commit;
