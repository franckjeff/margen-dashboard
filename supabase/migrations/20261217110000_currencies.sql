-- Currency per organization: USD or HKD. Admins set an organization's currency; its requests and orders are priced in
-- it, from a separate HKD price list kept beside the USD one (each tier and extra has a USD and an HKD price, with the
-- same tiers and minimums). Each request and order keeps the currency it was priced in: changing an organization's
-- currency only changes new requests, and orders priced again. Shipping and design are in the order's currency.

alter table public.organizations add column currency text not null default 'USD' check (currency in ('USD', 'HKD'));

-- Clubs change their organization's address, not its currency.
create or replace function private.limit_club_organization_changes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select private.is_admin()) or auth.uid() is null then
    return new;
  end if;
  if new.name is distinct from old.name
     or new.onedrive_path is distinct from old.onedrive_path
     or new.created_at is distinct from old.created_at
     or new.currency is distinct from old.currency
     or new.id is distinct from old.id then
    raise exception 'You can only change your organization''s address and where its orders ship.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- The HKD price list: a price per tier and group, and per extra. Empty until entered: an HKD order needing one isn't
-- priced yet.
alter table public.price_tiers add column unit_price_hkd numeric(10,2) check (unit_price_hkd >= 0);
alter table public.price_extras add column unit_price_hkd numeric(10,2) check (unit_price_hkd >= 0);

alter table public.order_requests add column currency text not null default 'USD' check (currency in ('USD', 'HKD'));
alter table public.order_prices add column currency text not null default 'USD' check (currency in ('USD', 'HKD'));

-- An organization's currency, USD when there's none.
create function private.organization_currency(organization uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select o.currency from public.organizations o where o.id = organization), 'USD');
$$;

-- A request is in the currency of the organization it's for: one of the sender's own organizations with that name
-- (any organization with that name, for an admin), USD when there's none.
create function private.request_currency() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.currency := coalesce((
    select o.currency from public.organizations o
    where lower(btrim(o.name)) = lower(btrim(new.organization_name))
      and ((select private.is_admin()) or o.id in (select private.my_organizations()))
    order by o.created_at
    limit 1), 'USD');
  return new;
end;
$$;
create trigger order_requests_currency before insert on public.order_requests
  for each row execute function private.request_currency();

-- The quote, in a currency: USD prices, or the HKD price list. A price missing in that currency leaves the total
-- unknown, as a missing USD price always did. The design fee given is in that currency.
drop function private.price_quote(jsonb, boolean, boolean, numeric);
create function private.price_quote(lines jsonb, hi_vis boolean, heavyweight boolean, design_fee numeric default null, currency text default 'USD')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  hkd boolean := currency = 'HKD';
  total_pieces integer;
  named integer;
  unpriced integer;
  styles jsonb;
  extras jsonb;
  style_total numeric;
  style_missing boolean;
  extras_total numeric;
  extras_missing boolean;
begin
  select coalesce(sum(l.quantity), 0), coalesce(sum(l.quantity) filter (where l.custom_name is not null), 0)
  into total_pieces, named
  from private.quote_lines(lines) l;

  select coalesce(sum(l.quantity), 0) into unpriced
  from private.quote_lines(lines) l
  left join public.items i on i.id = l.item_id
  left join public.price_groups g on g.id = i.price_group_id
  where g.id is null;

  -- One row per price group, with its style's minimum checked on all the style's pieces.
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'group', jsonb_build_object('id', g.id, 'name', private.price_group_label(g.id), 'min_quantity', st.min_quantity),
      'pieces', s.pieces,
      'tier_from', t.min_quantity,
      'unit_price', t.price,
      'total', round(t.price * s.pieces, 2),
      'below_minimum', s.style_pieces < st.min_quantity
    ) order by st.position, g.number), '[]'::jsonb),
    sum(round(t.price * s.pieces, 2)),
    bool_or(t.price is null)
  into styles, style_total, style_missing
  from (
    select x.price_group_id, x.pieces, sum(x.pieces) over (partition by g2.style_id) style_pieces
    from (
      select i.price_group_id, sum(l.quantity) pieces
      from private.quote_lines(lines) l
      join public.items i on i.id = l.item_id
      where i.price_group_id is not null
      group by i.price_group_id
    ) x
    join public.price_groups g2 on g2.id = x.price_group_id
  ) s
  join public.price_groups g on g.id = s.price_group_id
  join public.styles st on st.id = g.style_id
  left join lateral (
    select t.min_quantity, case when hkd then t.unit_price_hkd else t.unit_price end price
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
    coalesce(sum(round(c.price * c.pieces, 2)), 0),
    coalesce(bool_or(c.price is null), false)
  into extras, extras_total, extras_missing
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
      case when e.code = 'design' then coalesce(design_fee, case when hkd then e.unit_price_hkd else e.unit_price end)
        when hkd then e.unit_price_hkd else e.unit_price end price
  ) c
  where c.pieces > 0;

  return jsonb_build_object(
    'pieces', total_pieces,
    'currency', case when hkd then 'HKD' else 'USD' end,
    'styles', styles,
    'extras', extras,
    'unpriced_pieces', unpriced,
    'total', case when unpriced = 0 and not coalesce(style_missing, false) and not extras_missing then coalesce(style_total, 0) + extras_total end,
    'options', jsonb_build_object('hi_vis', coalesce(hi_vis, false), 'heavyweight', coalesce(heavyweight, false))
  );
end;
$$;
revoke all on function private.price_quote(jsonb, boolean, boolean, numeric, text) from public, anon, authenticated;

-- A request is priced in its own currency.
create or replace function private.price_order_requests() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.order_requests r
  set quote = private.price_quote(
    (select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'quantity', l.quantity, 'custom_name', l.custom_name))
     from public.order_request_lines l where l.request_id = r.id),
    r.hi_vis, r.heavyweight, null, r.currency)
  where r.id in (select distinct request_id from new_lines);
  return null;
end;
$$;

-- An order made from a request keeps the request's price, in its currency.
create or replace function private.keep_request_price() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.order_id is not null and old.order_id is distinct from new.order_id and new.quote is not null then
    insert into public.order_prices (order_id, quote, subtotal, priced_at, currency)
    values (new.order_id, new.quote, (new.quote->>'total')::numeric, new.created_at, new.currency)
    on conflict (order_id) do update set quote = excluded.quote, subtotal = excluded.subtotal, priced_at = excluded.priced_at,
      currency = excluded.currency, updated_at = now();
  end if;
  return null;
end;
$$;

-- Pricing an order uses its organization's currency today. When that changes the order's currency, its shipping and
-- design fee were in the old one, so they're cleared to be entered again.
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

-- An order's price history says which currency each amount is in.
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

-- Price history records HKD prices too.
create or replace function private.log_price_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  old_row jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  new_row jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  kind text;
  subject text;
  changes jsonb;
  group_id uuid;
  group_name text;
begin
  if tg_table_name = 'price_groups' then
    kind := 'style';
    subject := coalesce(new_row ->> 'name', old_row ->> 'name');
    changes := private.price_changes(old_row, new_row, array['name', 'min_quantity']);
  elsif tg_table_name = 'price_tiers' then
    kind := 'tier';
    group_id := coalesce(new_row ->> 'price_group_id', old_row ->> 'price_group_id')::uuid;
    select g.name into group_name from public.price_groups g where g.id = group_id;
    if group_name is null then
      return null;
    end if;
    subject := format('%s, from %s pieces', group_name, coalesce(new_row ->> 'min_quantity', old_row ->> 'min_quantity'));
    changes := private.price_changes(old_row, new_row, array['min_quantity', 'unit_price', 'unit_price_hkd']);
  elsif tg_table_name = 'price_extras' then
    kind := 'extra';
    subject := coalesce(new_row ->> 'label', old_row ->> 'label');
    changes := private.price_changes(old_row, new_row, array['label', 'unit_price', 'unit_price_hkd']);
  else
    if coalesce(old_row -> 'price_group_id', 'null') = coalesce(new_row -> 'price_group_id', 'null') or tg_op = 'DELETE' then
      return null;
    end if;
    kind := 'item';
    subject := new_row ->> 'name';
    changes := jsonb_build_object('style', jsonb_build_object(
      'from', (select to_jsonb(g.name) from public.price_groups g where g.id = (old_row ->> 'price_group_id')::uuid),
      'to', (select to_jsonb(g.name) from public.price_groups g where g.id = (new_row ->> 'price_group_id')::uuid)));
    if changes #> '{style,from}' = 'null' and changes #> '{style,to}' = 'null' then
      return null;
    end if;
    insert into public.price_events (kind, subject, action, changes, changed_by)
    values (kind, subject, 'updated', changes, (select id from public.profiles where id = (select auth.uid())));
    return null;
  end if;

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  insert into public.price_events (kind, subject, action, changes, changed_by)
  values (
    kind,
    subject,
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$$;

-- An order's price row starts in the currency of the quote saved in it, or its organization's currency (shipping or a
-- design fee entered before the order is priced).
create function private.order_price_currency() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.currency := coalesce(new.quote->>'currency',
    (select private.organization_currency(o.organization_id) from public.orders o where o.id = new.order_id), 'USD');
  return new;
end;
$$;
create trigger order_prices_currency before insert on public.order_prices
  for each row execute function private.order_price_currency();
