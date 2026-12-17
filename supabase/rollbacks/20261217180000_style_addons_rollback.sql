-- Undoes 20261217180000_style_addons: Hi-Vis, Heavyweight and the name print are order-wide extras again, with
-- the prices Racer Jerseys' add-ons have now. Revert the app commit first. Add-ons of other styles are removed, and an
-- order keeps Hi-Vis or Heavyweight only if it had Racer Jerseys' one ticked. Re-price orders afterwards if needed.
begin;

alter table public.price_extras drop constraint price_extras_code_check;
alter table public.price_extras add constraint price_extras_code_check
  check (code = any (array['hi_vis', 'heavyweight', 'name_print', 'design']));
insert into public.price_extras (code, label, unit_price, unit_price_hkd, per_order)
select x.code, coalesce(a.label, x.label), coalesce(a.unit_price, x.price), a.unit_price_hkd, false
from (values ('hi_vis', 'Hi-Vis colour (Fluro)', 2, 1), ('heavyweight', 'Heavyweight fabric (thicker & warmer)', 3, 2),
             ('name_print', 'Personalized name print', 5, 3)) x(code, label, price, pos)
left join lateral (
  select a.* from public.style_addons a join public.styles s on s.id = a.style_id
  where s.name = 'Racer Jerseys' and ((x.code = 'name_print' and a.charge = 'named') or (x.code <> 'name_print' and a.position = x.pos and a.charge = 'piece'))
  order by a.created_at limit 1
) a on true
on conflict (code) do nothing;

alter table public.orders add column hi_vis boolean not null default false, add column heavyweight boolean not null default false;
alter table public.order_requests add column hi_vis boolean not null default false, add column heavyweight boolean not null default false;
update public.orders o set
  hi_vis = exists (select 1 from public.style_addons a where a.id = any (o.addon_ids) and a.label = (select label from public.price_extras where code = 'hi_vis')),
  heavyweight = exists (select 1 from public.style_addons a where a.id = any (o.addon_ids) and a.label = (select label from public.price_extras where code = 'heavyweight'))
where o.addon_ids <> '{}';
update public.order_requests o set
  hi_vis = exists (select 1 from public.style_addons a where a.id = any (o.addon_ids) and a.label = (select label from public.price_extras where code = 'hi_vis')),
  heavyweight = exists (select 1 from public.style_addons a where a.id = any (o.addon_ids) and a.label = (select label from public.price_extras where code = 'heavyweight'))
where o.addon_ids <> '{}';

drop trigger orders_clean_addons on public.orders;
drop trigger order_requests_clean_addons on public.order_requests;
drop function private.clean_addon_ids();

drop view public.order_list;
alter table public.orders drop column addon_ids;
alter table public.order_requests drop column addon_ids;
create view public.order_list with (security_invoker = true) as
 SELECT id, margen_order_id, factory_order_id, organization_id, created_at, order_status, production_status, factory_id,
    estimated_ship_date, actual_ship_date, shipping_method, tracking_number, archived_at, organization_name, pieces,
    margen_order_id COLLATE natural_sort AS sort_id,
    factory_order_id COLLATE natural_sort AS sort_factory_order,
    COALESCE(( SELECT g.name FROM public.organizations g WHERE g.id = o.organization_id), organization_name) COLLATE natural_sort AS sort_organization,
    (( SELECT f.name FROM public.factories f WHERE f.id = o.factory_id)) COLLATE natural_sort AS sort_factory,
    array_position(ARRAY['received'::text, 'accepted'::text, 'in_production'::text, 'shipped'::text, 'cancelled'::text], order_status) AS sort_status,
    array_position(ARRAY['received'::text, 'accepted'::text, 'artwork_in_progress'::text, 'in_printing_queue'::text, 'sewing'::text, 'trimming'::text, 'shipped'::text], production_status) AS sort_production,
    (EXISTS ( SELECT 1 FROM public.organization_contacts l JOIN public.contacts c ON c.id = l.contact_id
          WHERE l.organization_id = o.organization_id AND l.is_default AND COALESCE(c.email, ''::text) <> ''::text)) AS order_has_contact_email,
    lower(concat_ws(' '::text, margen_order_id, factory_order_id,
        COALESCE(( SELECT g.name FROM public.organizations g WHERE g.id = o.organization_id), organization_name),
        ( SELECT f.name FROM public.factories f WHERE f.id = o.factory_id),
        CASE order_status WHEN 'received'::text THEN 'Received'::text WHEN 'accepted'::text THEN 'Ready for prod'::text
            WHEN 'in_production'::text THEN 'In production'::text WHEN 'shipped'::text THEN 'Shipped'::text
            WHEN 'cancelled'::text THEN 'Cancelled'::text ELSE NULL::text END,
        CASE COALESCE(production_status, ''::text) WHEN ''::text THEN 'Not started'::text WHEN 'received'::text THEN 'Received'::text
            WHEN 'accepted'::text THEN 'Accepted'::text WHEN 'artwork_in_progress'::text THEN 'Artwork in progress'::text
            WHEN 'in_printing_queue'::text THEN 'In printing queue'::text WHEN 'sewing'::text THEN 'Sewing'::text
            WHEN 'trimming'::text THEN 'Trimming'::text WHEN 'shipped'::text THEN 'Shipped'::text ELSE NULL::text END)) AS search_text,
    hi_vis,
    heavyweight
   FROM public.orders o;
revoke all on public.order_list from public, anon, authenticated;
grant select on public.order_list to authenticated;
grant all on public.order_list to service_role;

drop function private.price_quote(jsonb, uuid[], numeric, text);
create function private.price_quote(lines jsonb, hi_vis boolean, heavyweight boolean, design_fee numeric default null, currency text default 'USD')
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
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

create or replace function public.price_order(order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function private.price_order_requests()
returns trigger language plpgsql security definer set search_path = '' as $$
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

create or replace function public.convert_order_request(request_id uuid, margen_order_id text, organization_id uuid default null)
returns uuid language plpgsql set search_path = '' as $$
declare
  new_order uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can turn order requests into orders.';
  end if;
  if not exists (select 1 from public.order_requests r where r.id = request_id and r.status = 'new') then
    raise exception 'This order request has already been handled.';
  end if;
  if coalesce(btrim(margen_order_id), '') = '' then
    raise exception 'Enter a Margen order ID.';
  end if;
  insert into public.orders (margen_order_id, organization_id, hi_vis, heavyweight, needed_by, race_date, race_name)
  select btrim(convert_order_request.margen_order_id), convert_order_request.organization_id, r.hi_vis, r.heavyweight,
    r.needed_by, r.race_date, r.race_name
  from public.order_requests r where r.id = request_id
  returning id into new_order;
  insert into public.order_items (order_id, item_id, size, custom_name, quantity)
  select new_order, l.item_id, l.size, l.custom_name, l.quantity
  from public.order_request_lines l
  where l.request_id = convert_order_request.request_id;
  update public.order_requests r set status = 'converted', order_id = new_order where r.id = request_id;
  return new_order;
end;
$$;

drop function public.submit_order_request(text, text, text, text, text, text, jsonb, text, uuid[], date, date, text);
create function public.submit_order_request(organization_name text, contact_name text, email text, phone text, notes text,
  file_name text, lines jsonb, website text default null, hi_vis boolean default false, heavyweight boolean default false,
  needed_by date default null, race_date date default null, race_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  request uuid;
  clean_email text := lower(btrim(email));
begin
  if not (select private.is_admin())
     and not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'club' and p.disabled_at is null) then
    raise exception 'Sign in with your club account to send an order.' using errcode = '42501';
  end if;
  if coalesce(btrim(website), '') <> '' then
    return;
  end if;
  if (select count(*) from public.order_requests r where r.email = clean_email and r.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You''ve sent several order requests in the last hour. Please wait a little before sending another.';
  end if;
  if (select count(*) from public.order_requests r where r.created_at > now() - interval '1 hour') >= 50 then
    raise exception 'We''re receiving a lot of order requests right now. Please try again in an hour.';
  end if;
  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) = 0 then
    raise exception 'Add at least one item to your order.';
  end if;
  if jsonb_array_length(lines) > 500 then
    raise exception 'An order request can have at most 500 lines.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(lines) l
    where not exists (select 1 from public.items i where i.id::text = l->>'item_id')
       or coalesce(l->>'size', '') not in ('XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '2', '4', '6', '8', '10', '12', '14', '16')
       or case when l->>'quantity' ~ '^[0-9]{1,5}$' then (l->>'quantity')::integer < 1 else true end
  ) then
    raise exception 'Some lines have an unknown item or size, or a quantity that isn''t a whole number from 1 to 99999.';
  end if;
  if exists (select 1 from jsonb_array_elements(lines) l where length(btrim(coalesce(l->>'custom_name', ''))) > 40) then
    raise exception 'A custom name can be at most 40 characters.';
  end if;
  if needed_by < current_date then
    raise exception 'The date you need the order by has already passed.';
  end if;
  if length(btrim(coalesce(race_name, ''))) > 100 then
    raise exception 'A race name can be at most 100 characters.';
  end if;
  insert into public.order_requests (organization_name, contact_name, email, phone, notes, file_name, hi_vis, heavyweight,
    needed_by, race_date, race_name)
  values (btrim(organization_name), btrim(contact_name), clean_email, nullif(btrim(phone), ''), nullif(btrim(notes), ''),
    nullif(btrim(file_name), ''), coalesce(hi_vis, false), coalesce(heavyweight, false), submit_order_request.needed_by,
    submit_order_request.race_date, nullif(btrim(submit_order_request.race_name), ''))
  returning id into request;
  insert into public.order_request_lines (request_id, item_id, size, custom_name, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');
end;
$$;
revoke all on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean, date, date, text) from public, anon;
grant execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean, date, date, text) to authenticated, service_role;

-- The order history goes back to Hi-Vis and Heavyweight; the add-on changes already logged stay as they are.
create or replace function private.log_order_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  old_row jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  new_row jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  changes jsonb := '{}'::jsonb;
  field text;
  old_name text;
  new_name text;
begin
  foreach field in array array[
    'margen_order_id', 'factory_order_id', 'order_status', 'production_status',
    'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number', 'archived_at', 'hi_vis', 'heavyweight',
    'delivery_name', 'delivery_phone', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city',
    'delivery_state', 'delivery_postal_code', 'delivery_country', 'delivery_note',
    'needed_by', 'race_date', 'race_name'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;
  if coalesce(old_row -> 'organization_id', 'null') is distinct from coalesce(new_row -> 'organization_id', 'null') then
    select name into old_name from public.organizations where id = (old_row ->> 'organization_id')::uuid;
    select name into new_name from public.organizations where id = (new_row ->> 'organization_id')::uuid;
    changes := changes || jsonb_build_object('organization', jsonb_build_object('from', old_name, 'to', new_name));
  end if;
  if coalesce(old_row -> 'factory_id', 'null') is distinct from coalesce(new_row -> 'factory_id', 'null') then
    old_name := null;
    new_name := null;
    select name into old_name from public.factories where id = (old_row ->> 'factory_id')::uuid;
    select name into new_name from public.factories where id = (new_row ->> 'factory_id')::uuid;
    changes := changes || jsonb_build_object('factory', jsonb_build_object('from', old_name, 'to', new_name));
  end if;
  if coalesce(old_row -> 'project_id', 'null') is distinct from coalesce(new_row -> 'project_id', 'null') then
    old_name := null;
    new_name := null;
    select name into old_name from public.projects where id = (old_row ->> 'project_id')::uuid;
    select name into new_name from public.projects where id = (new_row ->> 'project_id')::uuid;
    changes := changes || jsonb_build_object('project', jsonb_build_object('from', old_name, 'to', new_name));
  end if;
  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;
  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  values (coalesce(new.id, old.id), coalesce(new.margen_order_id, old.margen_order_id),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes, (select id from public.profiles where id = auth.uid()));
  return null;
end;
$$;
drop function private.addon_labels(jsonb);
drop function public.addon_names();

drop table public.style_addons;

delete from supabase_migrations.schema_migrations where version = '20261217180000';
commit;
