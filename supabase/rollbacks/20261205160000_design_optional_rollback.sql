-- Rolls back 20261205160000_design_optional.sql: the design fee on every order again, with an admin's own fee per
-- order. Revert the app commit first. Saved prices it took the design out of stay without it until priced again. Run
-- it before the style order rollback.
begin;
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

create or replace function public.set_order_design_fee(order_id uuid, fee numeric)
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
delete from supabase_migrations.schema_migrations where version = '20261205160000';
commit;
