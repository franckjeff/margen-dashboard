-- Prices for custom orders, which admins keep up to date on the Prices page and clubs see as a quote when they order.
--
-- Each item belongs to a style (price_groups), e.g. "Tank, Sleeveless & Racerback". A style has a price per piece for
-- each quantity tier (price_tiers): the tier is picked by the quantity of the WHOLE order, all styles together, so
-- 15 tanks and 15 hoodies are priced at the 21-50 tier. A style also has a minimum quantity per order (11 pieces).
-- Extras (price_extras) cost a fixed amount per piece: Hi-Vis and Heavyweight are chosen for the whole order, and the
-- name print is added to every piece with a custom name. Shipping is added later, once it's known.
-- Prices are in US dollars.
--
-- Admins change everything; clubs (and admins) read it. Factories and other accounts don't see prices.

create table public.price_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name = btrim(name) and name <> ''),
  -- The fewest pieces of this style an order can have.
  min_quantity integer not null default 11 check (min_quantity between 1 and 99999),
  created_at timestamptz not null default now()
);

create table public.price_tiers (
  id uuid primary key default gen_random_uuid(),
  price_group_id uuid not null references public.price_groups (id) on delete cascade,
  -- The tier applies from this many pieces in the whole order, up to the next tier.
  min_quantity integer not null check (min_quantity between 1 and 99999),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  unique (price_group_id, min_quantity)
);

create table public.price_extras (
  code text primary key check (code in ('hi_vis', 'heavyweight', 'name_print')),
  label text not null check (label = btrim(label) and label <> ''),
  unit_price numeric(10, 2) not null check (unit_price >= 0)
);

alter table public.items add column price_group_id uuid references public.price_groups (id) on delete set null;
create index items_price_group_id_idx on public.items (price_group_id);

-- Chosen for the whole order.
alter table public.order_requests
  add column hi_vis boolean not null default false,
  add column heavyweight boolean not null default false;
alter table public.orders
  add column hi_vis boolean not null default false,
  add column heavyweight boolean not null default false;

alter table public.price_groups enable row level security;
alter table public.price_tiers enable row level security;
alter table public.price_extras enable row level security;

create policy "Admins have full access to price groups" on public.price_groups
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Clubs read price groups" on public.price_groups
  for select to authenticated using ((select private.my_role()) = 'club');
create policy "Admins have full access to price tiers" on public.price_tiers
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Clubs read price tiers" on public.price_tiers
  for select to authenticated using ((select private.my_role()) = 'club');
create policy "Admins have full access to price extras" on public.price_extras
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Clubs read price extras" on public.price_extras
  for select to authenticated using ((select private.my_role()) = 'club');
revoke all on public.price_groups, public.price_tiers, public.price_extras from anon;

-- The price table as of December 2026 (Racer Jerseys, made from RPET for on-water use).
insert into public.price_groups (name, min_quantity) values
  ('Tank, Sleeveless & Racerback', 11),
  ('Short Sleeve', 11),
  ('Long Sleeve', 11),
  ('Hoodie', 11);
insert into public.price_tiers (price_group_id, min_quantity, unit_price)
select g.id, t.min_quantity, t.unit_price
from (values
  ('Tank, Sleeveless & Racerback', 11, 30), ('Tank, Sleeveless & Racerback', 21, 27), ('Tank, Sleeveless & Racerback', 51, 26), ('Tank, Sleeveless & Racerback', 101, 25),
  ('Short Sleeve', 11, 31), ('Short Sleeve', 21, 28), ('Short Sleeve', 51, 27), ('Short Sleeve', 101, 26),
  ('Long Sleeve', 11, 33), ('Long Sleeve', 21, 30), ('Long Sleeve', 51, 29), ('Long Sleeve', 101, 28),
  ('Hoodie', 11, 42), ('Hoodie', 21, 39), ('Hoodie', 51, 38), ('Hoodie', 101, 37)
) t (group_name, min_quantity, unit_price)
join public.price_groups g on g.name = t.group_name;
insert into public.price_extras (code, label, unit_price) values
  ('hi_vis', 'Hi-Vis colour (Fluro)', 2),
  ('heavyweight', 'Heavyweight fabric (thicker & warmer)', 3),
  ('name_print', 'Personalized name print', 5);

-- Each item's style, from its name. Items that match none are left without one, for an admin to set.
update public.items i set price_group_id = g.id
from public.price_groups g
where g.name = case
  when i.name ~* 'hoodie' then 'Hoodie'
  when i.name ~* 'long sleeve' then 'Long Sleeve'
  when i.name ~* 'short sleeve' then 'Short Sleeve'
  when i.name ~* 'tank|sleeveless|racerback' then 'Tank, Sleeveless & Racerback'
end;

-- The items a club can order, now with their style, so the order form can price them.
drop function public.order_entry_items();
create function public.order_entry_items()
returns table (id uuid, item_code text, name text, price_group_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.item_code, i.name, i.price_group_id from public.items i order by i.name;
$$;
revoke execute on function public.order_entry_items() from public, anon;
grant execute on function public.order_entry_items() to authenticated;

-- Sending an order request: now with the whole order's Hi-Vis and Heavyweight choices (both optional, so an app that
-- doesn't send them still works).
drop function public.submit_order_request(text, text, text, text, text, text, jsonb, text);
create function public.submit_order_request(organization_name text, contact_name text, email text, phone text, notes text, file_name text, lines jsonb, website text default null, hi_vis boolean default false, heavyweight boolean default false)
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

  insert into public.order_requests (organization_name, contact_name, email, phone, notes, file_name, hi_vis, heavyweight)
  values (
    btrim(organization_name),
    btrim(contact_name),
    clean_email,
    nullif(btrim(phone), ''),
    nullif(btrim(notes), ''),
    nullif(btrim(file_name), ''),
    coalesce(hi_vis, false),
    coalesce(heavyweight, false)
  )
  returning id into request;

  insert into public.order_request_lines (request_id, item_id, size, custom_name, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');
end;
$$;
revoke execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean) from public, anon;
grant execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean) to authenticated;

-- Turning a request into an order keeps its Hi-Vis and Heavyweight choices.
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

  insert into public.orders (margen_order_id, organization_id, hi_vis, heavyweight)
  select btrim(convert_order_request.margen_order_id), convert_order_request.organization_id, r.hi_vis, r.heavyweight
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

-- The order history also shows Hi-Vis and Heavyweight being turned on or off.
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
    'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number', 'archived_at', 'hi_vis', 'heavyweight'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  -- Store the organization and factory by name, so the trail still reads right if they are renamed or removed later.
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

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  values (
    coalesce(new.id, old.id),
    coalesce(new.margen_order_id, old.margen_order_id),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    -- Null when the change came from outside the app (SQL editor, service key).
    (select id from public.profiles where id = auth.uid())
  );
  return null;
end;
$$;
