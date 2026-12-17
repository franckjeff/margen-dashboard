-- Undoes 20261217110000_currencies: everything is in USD again. HKD prices, organizations' currencies and the
-- currency saved on requests and orders are dropped; amounts saved in HKD stay as numbers, so price HKD orders again.
-- Run after reverting the app commit.
begin;
drop trigger order_requests_currency on public.order_requests;
drop trigger order_prices_currency on public.order_prices;
drop function private.order_price_currency();
drop function private.request_currency();
drop function private.price_quote(jsonb, boolean, boolean, numeric, text);
create function private.price_quote(lines jsonb, hi_vis boolean, heavyweight boolean, design_fee numeric default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  total_pieces integer; named integer; unpriced integer; styles jsonb; extras jsonb; style_total numeric; style_missing boolean; extras_total numeric;
begin
  select coalesce(sum(l.quantity), 0), coalesce(sum(l.quantity) filter (where l.custom_name is not null), 0) into total_pieces, named from private.quote_lines(lines) l;
  select coalesce(sum(l.quantity), 0) into unpriced from private.quote_lines(lines) l left join public.items i on i.id = l.item_id left join public.price_groups g on g.id = i.price_group_id where g.id is null;
  select coalesce(jsonb_agg(jsonb_build_object('group', jsonb_build_object('id', g.id, 'name', private.price_group_label(g.id), 'min_quantity', st.min_quantity),
      'pieces', s.pieces, 'tier_from', t.min_quantity, 'unit_price', t.unit_price, 'total', round(t.unit_price * s.pieces, 2), 'below_minimum', s.style_pieces < st.min_quantity
    ) order by st.position, g.number), '[]'::jsonb), sum(round(t.unit_price * s.pieces, 2)), bool_or(t.unit_price is null)
  into styles, style_total, style_missing
  from (select x.price_group_id, x.pieces, sum(x.pieces) over (partition by g2.style_id) style_pieces
    from (select i.price_group_id, sum(l.quantity) pieces from private.quote_lines(lines) l join public.items i on i.id = l.item_id where i.price_group_id is not null group by i.price_group_id) x
    join public.price_groups g2 on g2.id = x.price_group_id) s
  join public.price_groups g on g.id = s.price_group_id join public.styles st on st.id = g.style_id
  left join lateral (select t.min_quantity, t.unit_price from public.price_tiers t where t.price_group_id = g.id
    order by t.min_quantity <= total_pieces desc, case when t.min_quantity <= total_pieces then -t.min_quantity else t.min_quantity end limit 1) t on true;
  select coalesce(jsonb_agg(jsonb_build_object('code', e.code, 'label', e.label, 'pieces', c.pieces, 'unit_price', c.price, 'total', round(c.price * c.pieces, 2), 'per_order', e.per_order) order by c.n), '[]'::jsonb),
    coalesce(sum(round(c.price * c.pieces, 2)), 0) into extras, extras_total
  from public.price_extras e cross join lateral (select case e.code when 'hi_vis' then 1 when 'heavyweight' then 2 when 'name_print' then 3 else 4 end n,
      case when e.per_order then case when total_pieces > 0 and design_fee is not null then 1 else 0 end
        when e.code = 'hi_vis' then case when coalesce(hi_vis, false) then total_pieces else 0 end
        when e.code = 'heavyweight' then case when coalesce(heavyweight, false) then total_pieces else 0 end
        when e.code = 'name_print' then named else 0 end pieces,
      case when e.code = 'design' then coalesce(design_fee, e.unit_price) else e.unit_price end price) c
  where c.pieces > 0;
  return jsonb_build_object('pieces', total_pieces, 'styles', styles, 'extras', extras, 'unpriced_pieces', unpriced,
    'total', case when unpriced = 0 and not coalesce(style_missing, false) then coalesce(style_total, 0) + extras_total end,
    'options', jsonb_build_object('hi_vis', coalesce(hi_vis, false), 'heavyweight', coalesce(heavyweight, false)));
end;
$$;
revoke all on function private.price_quote(jsonb, boolean, boolean, numeric) from public, anon, authenticated;
create or replace function private.price_order_requests() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.order_requests r set quote = private.price_quote(
    (select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'quantity', l.quantity, 'custom_name', l.custom_name)) from public.order_request_lines l where l.request_id = r.id),
    r.hi_vis, r.heavyweight)
  where r.id in (select distinct request_id from new_lines);
  return null;
end;
$$;
create or replace function private.keep_request_price() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.order_id is not null and old.order_id is distinct from new.order_id and new.quote is not null then
    insert into public.order_prices (order_id, quote, subtotal, priced_at) values (new.order_id, new.quote, (new.quote->>'total')::numeric, new.created_at)
    on conflict (order_id) do update set quote = excluded.quote, subtotal = excluded.subtotal, priced_at = excluded.priced_at, updated_at = now();
  end if;
  return null;
end;
$$;
create or replace function public.price_order(order_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare q jsonb;
begin
  if not (select private.is_admin()) then raise exception 'Only admins can price orders.' using errcode = '42501'; end if;
  select private.price_quote(coalesce((select jsonb_agg(jsonb_build_object('item_id', l.item_id, 'quantity', l.quantity, 'custom_name', l.custom_name)) from public.order_items l where l.order_id = o.id), '[]'::jsonb),
    o.hi_vis, o.heavyweight, (select p.design_fee from public.order_prices p where p.order_id = o.id))
  into q from public.orders o where o.id = price_order.order_id;
  if q is null then raise exception 'This order doesn''t exist.'; end if;
  insert into public.order_prices (order_id, quote, subtotal, priced_at) values (price_order.order_id, q, (q->>'total')::numeric, now())
  on conflict on constraint order_prices_pkey do update set quote = excluded.quote, subtotal = excluded.subtotal, priced_at = excluded.priced_at, updated_at = now();
end;
$$;
-- The order price history and price history functions keep recording a currency / HKD field that no longer changes:
-- harmless. limit_club_organization_changes is replaced below without the currency.
create or replace function private.limit_club_organization_changes() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select private.is_admin()) or auth.uid() is null then return new; end if;
  if new.name is distinct from old.name or new.onedrive_path is distinct from old.onedrive_path or new.created_at is distinct from old.created_at or new.id is distinct from old.id then
    raise exception 'You can only change your organization''s address and where its orders ship.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop function private.organization_currency(uuid);
alter table public.order_prices drop column currency;
alter table public.order_requests drop column currency;
alter table public.price_extras drop column unit_price_hkd;
alter table public.price_tiers drop column unit_price_hkd;
alter table public.organizations drop column currency;
delete from supabase_migrations.schema_migrations where version = '20261217110000';
commit;
