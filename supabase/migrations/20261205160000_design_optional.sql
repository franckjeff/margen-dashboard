-- The design fee is no longer on every order: an order has a design only when an admin adds one. Adding it charges the
-- Prices page's design price of the day ($200 to start with), kept on the order, which the admin can change (e.g. to
-- $100) or remove. Clubs' prices on Submit an order and requests have no design.
-- - order_prices.design_fee: the order's design fee, or null for no design (it was "null: the default").
-- - price_quote charges the design fee only when one is given.
-- - set_order_design_fee: a fee adds or changes the design, null removes it.
-- - Requests and orders priced with the design automatically lose it, unless an admin set the order's fee.
--
-- To undo: supabase/rollbacks/20261205160000_design_optional_rollback.sql.

create or replace function private.price_quote(lines jsonb, hi_vis boolean, heavyweight boolean, design_fee numeric default null)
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
    ) order by g.position, g.name), '[]'::jsonb),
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
        when e.per_order then case when total_pieces > 0 and design_fee is not null then 1 else 0 end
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

-- Sets an order's design fee, or removes its design (null), and changes its saved price to match. The rest of the
-- price stays as it was priced. Admins only.
create or replace function public.set_order_design_fee(order_id uuid, fee numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  label text;
  q jsonb;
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
  if q is null or coalesce((q->>'pieces')::integer, 0) = 0 then
    return;
  end if;

  label := coalesce(
    (select e->>'label' from jsonb_array_elements(q->'extras') e where e->>'code' = 'design'),
    (select e.label from public.price_extras e where e.code = 'design'),
    'Design');
  select coalesce(jsonb_agg(e), '[]'::jsonb) into extras
  from jsonb_array_elements(q->'extras') e where e->>'code' <> 'design';
  if fee is not null then
    extras := extras || jsonb_build_array(jsonb_build_object(
      'code', 'design', 'label', label, 'pieces', 1, 'unit_price', fee, 'total', fee, 'per_order', true));
  end if;
  q := jsonb_set(q, '{extras}', extras);
  if q->>'total' is not null then
    q := jsonb_set(q, '{total}', to_jsonb(
      coalesce((select sum((s->>'total')::numeric) from jsonb_array_elements(q->'styles') s), 0)
      + coalesce((select sum((e->>'total')::numeric) from jsonb_array_elements(q->'extras') e), 0)));
  end if;
  update public.order_prices p set quote = q, subtotal = (q->>'total')::numeric where p.order_id = set_order_design_fee.order_id;
end;
$$;

-- Takes the design row out of a saved price, and its fee out of the total.
create function private.without_design(q jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when q is null or not exists (select 1 from jsonb_array_elements(q->'extras') e where e->>'code' = 'design') then q
    else jsonb_set(
      jsonb_set(q, '{extras}', coalesce((select jsonb_agg(e) from jsonb_array_elements(q->'extras') e where e->>'code' <> 'design'), '[]'::jsonb)),
      '{total}',
      case when q->>'total' is null then 'null'::jsonb
        else to_jsonb((q->>'total')::numeric - coalesce((select sum((e->>'total')::numeric) from jsonb_array_elements(q->'extras') e where e->>'code' = 'design'), 0))
      end)
  end;
$$;

update public.order_requests set quote = private.without_design(quote)
where quote is not null and private.without_design(quote) is distinct from quote;

update public.order_prices set quote = private.without_design(quote), subtotal = (private.without_design(quote)->>'total')::numeric
where design_fee is null and quote is not null and private.without_design(quote) is distinct from quote;

drop function private.without_design(jsonb);
