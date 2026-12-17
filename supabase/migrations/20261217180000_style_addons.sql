-- Add-ons belong to a style. Racer Jerseys has Hi-Vis, Heavyweight and the personalized name print; Hats or any other
-- style gets its own, which admins add on the Prices page. Each add-on has a USD and an HK$ price, and is charged:
--   piece: on every piece of its style in the order, when ticked for the order;
--   order: once, when ticked and the order has its style;
--   named: on every piece of its style with a custom name, without being ticked (the name print).
-- An order (and an order request) keeps the add-ons ticked for it in addon_ids, in place of the hi_vis and heavyweight
-- ticks, which applied to every piece whatever its style. Design stays a fee for the whole order, in price_extras.

create table public.style_addons (
  id uuid primary key default gen_random_uuid(),
  style_id uuid not null references public.styles (id) on delete cascade,
  label text not null check (label = btrim(label) and label <> '' and length(label) <= 80),
  unit_price numeric not null check (unit_price >= 0),
  unit_price_hkd numeric check (unit_price_hkd >= 0),
  charge text not null default 'piece' check (charge in ('piece', 'order', 'named')),
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index style_addons_style_id_idx on public.style_addons (style_id, position);
alter table public.style_addons enable row level security;
create policy "Admins have full access to style add-ons" on public.style_addons
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Clubs read style add-ons" on public.style_addons
  for select to authenticated using ((select private.my_role()) = 'club');
revoke all on public.style_addons from anon;
create trigger read_only_while_viewing_as before insert or delete or update on public.style_addons
  for each statement execute function private.refuse_while_viewing_as();

-- Today's per-piece extras become Racer Jerseys' add-ons, at the same prices.
do $$
declare
  jerseys uuid := (select s.id from public.styles s where s.name = 'Racer Jerseys');
begin
  if jerseys is null then
    raise exception 'No Racer Jerseys style to give the add-ons to.';
  end if;
  insert into public.style_addons (style_id, label, unit_price, unit_price_hkd, charge, position)
  select jerseys, e.label, e.unit_price, e.unit_price_hkd,
    case e.code when 'name_print' then 'named' else 'piece' end,
    case e.code when 'hi_vis' then 1 when 'heavyweight' then 2 else 3 end
  from public.price_extras e
  where e.code in ('hi_vis', 'heavyweight', 'name_print');
end $$;

-- Orders and requests: the ticked add-ons replace the two ticks.
alter table public.orders add column addon_ids uuid[] not null default '{}';
alter table public.order_requests add column addon_ids uuid[] not null default '{}';
update public.orders o set addon_ids = array(
  select a.id from public.style_addons a join public.price_extras e on e.label = a.label
  where (e.code = 'hi_vis' and o.hi_vis) or (e.code = 'heavyweight' and o.heavyweight) order by a.position)
where o.hi_vis or o.heavyweight;
update public.order_requests r set addon_ids = array(
  select a.id from public.style_addons a join public.price_extras e on e.label = a.label
  where (e.code = 'hi_vis' and r.hi_vis) or (e.code = 'heavyweight' and r.heavyweight) order by a.position)
where r.hi_vis or r.heavyweight;

delete from public.price_extras where code in ('hi_vis', 'heavyweight', 'name_print');
alter table public.price_extras drop constraint price_extras_code_check;
alter table public.price_extras add constraint price_extras_code_check check (code = 'design');

drop view public.order_list;
alter table public.orders drop column hi_vis, drop column heavyweight;
alter table public.order_requests drop column hi_vis, drop column heavyweight;

create view public.order_list with (security_invoker = true) as
 SELECT id,
    margen_order_id,
    factory_order_id,
    organization_id,
    created_at,
    order_status,
    production_status,
    factory_id,
    estimated_ship_date,
    actual_ship_date,
    shipping_method,
    tracking_number,
    archived_at,
    organization_name,
    pieces,
    margen_order_id COLLATE natural_sort AS sort_id,
    factory_order_id COLLATE natural_sort AS sort_factory_order,
    COALESCE(( SELECT g.name
           FROM public.organizations g
          WHERE g.id = o.organization_id), organization_name) COLLATE natural_sort AS sort_organization,
    (( SELECT f.name
           FROM public.factories f
          WHERE f.id = o.factory_id)) COLLATE natural_sort AS sort_factory,
    array_position(ARRAY['received'::text, 'accepted'::text, 'in_production'::text, 'shipped'::text, 'cancelled'::text], order_status) AS sort_status,
    array_position(ARRAY['received'::text, 'accepted'::text, 'artwork_in_progress'::text, 'in_printing_queue'::text, 'sewing'::text, 'trimming'::text, 'shipped'::text], production_status) AS sort_production,
    (EXISTS ( SELECT 1
           FROM public.organization_contacts l
             JOIN public.contacts c ON c.id = l.contact_id
          WHERE l.organization_id = o.organization_id AND l.is_default AND COALESCE(c.email, ''::text) <> ''::text)) AS order_has_contact_email,
    lower(concat_ws(' '::text, margen_order_id, factory_order_id, COALESCE(( SELECT g.name
           FROM public.organizations g
          WHERE g.id = o.organization_id), organization_name), ( SELECT f.name
           FROM public.factories f
          WHERE f.id = o.factory_id),
        CASE order_status
            WHEN 'received'::text THEN 'Received'::text
            WHEN 'accepted'::text THEN 'Ready for prod'::text
            WHEN 'in_production'::text THEN 'In production'::text
            WHEN 'shipped'::text THEN 'Shipped'::text
            WHEN 'cancelled'::text THEN 'Cancelled'::text
            ELSE NULL::text
        END,
        CASE COALESCE(production_status, ''::text)
            WHEN ''::text THEN 'Not started'::text
            WHEN 'received'::text THEN 'Received'::text
            WHEN 'accepted'::text THEN 'Accepted'::text
            WHEN 'artwork_in_progress'::text THEN 'Artwork in progress'::text
            WHEN 'in_printing_queue'::text THEN 'In printing queue'::text
            WHEN 'sewing'::text THEN 'Sewing'::text
            WHEN 'trimming'::text THEN 'Trimming'::text
            WHEN 'shipped'::text THEN 'Shipped'::text
            ELSE NULL::text
        END)) AS search_text,
    addon_ids
   FROM public.orders o;
revoke all on public.order_list from public, anon, authenticated;
grant select on public.order_list to authenticated;
grant all on public.order_list to service_role;

-- Only add-ons that exist and are ticked (not the automatic name print) are kept, each once, in the Prices page's order.
create function private.clean_addon_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.addon_ids is not distinct from old.addon_ids then
    return new;
  end if;
  new.addon_ids := coalesce((
    select array_agg(a.id order by s.position, a.position, a.id)
    from public.style_addons a join public.styles s on s.id = a.style_id
    where a.id = any (coalesce(new.addon_ids, '{}')) and a.charge <> 'named'), '{}');
  return new;
end;
$$;
revoke all on function private.clean_addon_ids() from public, anon, authenticated;
create trigger orders_clean_addons before insert or update of addon_ids on public.orders
  for each row execute function private.clean_addon_ids();
create trigger order_requests_clean_addons before insert or update of addon_ids on public.order_requests
  for each row execute function private.clean_addon_ids();

-- The price: each style's add-ons on that style's pieces, then the design fee.
drop function private.price_quote(jsonb, boolean, boolean, numeric, text);
create function private.price_quote(lines jsonb, addon_ids uuid[], design_fee numeric default null, currency text default 'USD')
returns jsonb
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  hkd boolean := currency = 'HKD';
  ticked uuid[] := coalesce(addon_ids, '{}');
  total_pieces integer;
  unpriced integer;
  styles jsonb;
  extras jsonb;
  style_total numeric;
  style_missing boolean;
  extras_total numeric;
  extras_missing boolean;
begin
  select coalesce(sum(l.quantity), 0) into total_pieces from private.quote_lines(lines) l;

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

  -- Each style's add-ons on its own pieces, in the Prices page's order; then the design fee, once per order.
  select
    coalesce(jsonb_agg(x.extra order by x.n1, x.n2, x.n3), '[]'::jsonb),
    coalesce(sum(x.total), 0),
    coalesce(bool_or(x.price is null), false)
  into extras, extras_total, extras_missing
  from (
    select st.position n1, a.position n2, a.id::text n3, c.price, round(c.price * c.pieces, 2) total,
      jsonb_build_object('code', a.id, 'label', a.label, 'style', st.name, 'pieces', c.pieces, 'unit_price', c.price,
        'total', round(c.price * c.pieces, 2), 'per_order', a.charge = 'order') extra
    from public.style_addons a
    join public.styles st on st.id = a.style_id
    cross join lateral (
      select coalesce(sum(l.quantity), 0) pieces, coalesce(sum(l.quantity) filter (where l.custom_name is not null), 0) named
      from private.quote_lines(lines) l
      join public.items i on i.id = l.item_id
      join public.catalog_items ci on ci.id = i.catalog_item_id
      where ci.style_id = a.style_id
    ) sp
    cross join lateral (
      select
        case a.charge
          when 'named' then sp.named
          when 'piece' then case when a.id = any (ticked) then sp.pieces else 0 end
          else case when a.id = any (ticked) and sp.pieces > 0 then 1 else 0 end
        end pieces,
        case when hkd then a.unit_price_hkd else a.unit_price end price
    ) c
    where c.pieces > 0
    union all
    select 1000000, 0, '', design_fee, design_fee,
      jsonb_build_object('code', 'design', 'label', e.label, 'pieces', 1, 'unit_price', design_fee, 'total', design_fee, 'per_order', true)
    from public.price_extras e
    where e.code = 'design' and total_pieces > 0 and design_fee is not null
  ) x;

  return jsonb_build_object(
    'pieces', total_pieces,
    'currency', case when hkd then 'HKD' else 'USD' end,
    'styles', styles,
    'extras', extras,
    'unpriced_pieces', unpriced,
    'total', case when unpriced = 0 and not coalesce(style_missing, false) and not extras_missing then coalesce(style_total, 0) + extras_total end,
    'options', jsonb_build_object('addon_ids', to_jsonb(ticked))
  );
end;
$$;
revoke all on function private.price_quote(jsonb, uuid[], numeric, text) from public, anon, authenticated;

create or replace function public.price_order(order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
    o.addon_ids,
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
    r.addon_ids, null, r.currency)
  where r.id in (select distinct request_id from new_lines);
  return null;
end;
$$;

create or replace function public.convert_order_request(request_id uuid, margen_order_id text, organization_id uuid default null)
returns uuid
language plpgsql
set search_path = ''
as $$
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

  insert into public.orders (margen_order_id, organization_id, addon_ids, needed_by, race_date, race_name)
  select btrim(convert_order_request.margen_order_id), convert_order_request.organization_id, r.addon_ids,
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

drop function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean, date, date, text);
create function public.submit_order_request(organization_name text, contact_name text, email text, phone text, notes text,
  file_name text, lines jsonb, website text default null, addon_ids uuid[] default '{}', needed_by date default null,
  race_date date default null, race_name text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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

  insert into public.order_requests (organization_name, contact_name, email, phone, notes, file_name, addon_ids,
    needed_by, race_date, race_name)
  values (
    btrim(organization_name),
    btrim(contact_name),
    clean_email,
    nullif(btrim(phone), ''),
    nullif(btrim(notes), ''),
    nullif(btrim(file_name), ''),
    coalesce(submit_order_request.addon_ids, '{}'),
    submit_order_request.needed_by,
    submit_order_request.race_date,
    nullif(btrim(submit_order_request.race_name), '')
  )
  returning id into request;

  insert into public.order_request_lines (request_id, item_id, size, custom_name, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');
end;
$$;
revoke all on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, uuid[], date, date, text) from public, anon;
grant execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, uuid[], date, date, text) to authenticated, service_role;

-- The order's history names the add-ons ticked, in place of Hi-Vis and Heavyweight.
create or replace function private.addon_labels(ids jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(s.name || ': ' || a.label order by s.position, a.position), '[]'::jsonb)
  from public.style_addons a join public.styles s on s.id = a.style_id
  where a.id::text in (select jsonb_array_elements_text(coalesce(ids, '[]'::jsonb)));
$$;
revoke all on function private.addon_labels(jsonb) from public, anon, authenticated;

create or replace function private.log_order_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number', 'archived_at',
    'delivery_name', 'delivery_phone', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city',
    'delivery_state', 'delivery_postal_code', 'delivery_country', 'delivery_note',
    'needed_by', 'race_date', 'race_name'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  if coalesce(old_row -> 'addon_ids', '[]') is distinct from coalesce(new_row -> 'addon_ids', '[]') then
    changes := changes || jsonb_build_object('add_ons', jsonb_build_object(
      'from', private.addon_labels(old_row -> 'addon_ids'), 'to', private.addon_labels(new_row -> 'addon_ids')));
  end if;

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
  values (
    coalesce(new.id, old.id),
    coalesce(new.margen_order_id, old.margen_order_id),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    (select id from public.profiles where id = auth.uid())
  );
  return null;
end;
$$;

-- The price history lists add-ons with the other extras, named with their style.
create or replace function private.log_price_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  elsif tg_table_name = 'style_addons' then
    kind := 'extra';
    subject := concat_ws(': ',
      (select s.name from public.styles s where s.id = coalesce(new_row ->> 'style_id', old_row ->> 'style_id')::uuid),
      coalesce(new_row ->> 'label', old_row ->> 'label'));
    changes := private.price_changes(old_row, new_row, array['label', 'unit_price', 'unit_price_hkd', 'charge']);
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
create trigger style_addons_audit after insert or delete or update on public.style_addons
  for each row execute function private.log_price_event();

-- The add-ons' names, without their prices, for everyone signed in: factories see which add-ons an order has.
create function public.addon_names()
returns table (id uuid, style_id uuid, style text, label text, charge text, "position" integer)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.style_id, s.name, a.label, a.charge, a.position
  from public.style_addons a join public.styles s on s.id = a.style_id
  where (select private.is_active_user())
  order by s.position, a.position, a.id;
$$;
revoke all on function public.addon_names() from public, anon;
grant execute on function public.addon_names() to authenticated, service_role;
