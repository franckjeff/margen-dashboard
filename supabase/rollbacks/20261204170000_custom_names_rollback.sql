-- Undoes 20261204170000_custom_names.sql. The names are lost: lines of an order (or order request) with the same item
-- and size are merged back into one, adding up their quantities. Revert the app commit first.

-- Order lines: one per item and size again.
with kept as (
  select distinct on (order_id, item_id, size) id, order_id, item_id, size
  from public.order_items order by order_id, item_id, size, custom_name nulls first, id
), totals as (
  select order_id, item_id, size, sum(quantity) as quantity from public.order_items group by order_id, item_id, size
)
update public.order_items oi set quantity = t.quantity
from kept k join totals t using (order_id, item_id, size)
where oi.id = k.id and oi.quantity <> t.quantity;
delete from public.order_items oi
where oi.id not in (
  select distinct on (order_id, item_id, size) id from public.order_items order by order_id, item_id, size, custom_name nulls first, id
);
alter table public.order_items drop constraint order_items_one_line_per_size_and_name;
alter table public.order_items drop column custom_name;
alter table public.order_items add constraint order_items_one_line_per_size unique (order_id, item_id, size);

-- Order request lines: the same.
with kept as (
  select distinct on (request_id, item_id, size) id, request_id, item_id, size
  from public.order_request_lines order by request_id, item_id, size, custom_name nulls first, id
), totals as (
  select request_id, item_id, size, sum(quantity) as quantity from public.order_request_lines group by request_id, item_id, size
)
update public.order_request_lines l set quantity = t.quantity
from kept k join totals t using (request_id, item_id, size)
where l.id = k.id and l.quantity <> t.quantity;
delete from public.order_request_lines l
where l.id not in (
  select distinct on (request_id, item_id, size) id from public.order_request_lines order by request_id, item_id, size, custom_name nulls first, id
);
alter table public.order_request_lines drop constraint order_request_lines_one_per_size_and_name;
alter table public.order_request_lines drop column custom_name;
alter table public.order_request_lines add constraint order_request_lines_one_per_size unique (request_id, item_id, size);

-- The functions as they were.
create or replace function public.submit_order_request(organization_name text, contact_name text, email text, phone text, notes text, file_name text, lines jsonb, website text default null)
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

  insert into public.order_requests (organization_name, contact_name, email, phone, notes, file_name)
  values (
    btrim(organization_name),
    btrim(contact_name),
    clean_email,
    nullif(btrim(phone), ''),
    nullif(btrim(notes), ''),
    nullif(btrim(file_name), '')
  )
  returning id into request;

  insert into public.order_request_lines (request_id, item_id, size, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size';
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

  insert into public.orders (margen_order_id, organization_id)
  values (btrim(margen_order_id), organization_id)
  returning id into new_order;

  insert into public.order_items (order_id, item_id, size, quantity)
  select new_order, l.item_id, l.size, l.quantity
  from public.order_request_lines l
  where l.request_id = convert_order_request.request_id;

  update public.order_requests r set status = 'converted', order_id = new_order where r.id = request_id;
  return new_order;
end;
$$;

create or replace function private.log_order_item_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  line_order uuid := coalesce(new.order_id, old.order_id);
  order_code text;
  old_item text;
  new_item text;
begin
  -- Lines removed because their order was deleted: the order's own "deleted" event covers them.
  select margen_order_id into order_code from public.orders where id = line_order;
  if not found then
    return null;
  end if;

  if tg_op = 'UPDATE' and (new.item_id, new.size, new.quantity, new.order_id) is not distinct from (old.item_id, old.size, old.quantity, old.order_id) then
    return null;
  end if;

  if tg_op <> 'INSERT' then
    select name into old_item from public.items where id = old.item_id;
  end if;
  if tg_op <> 'DELETE' then
    select name into new_item from public.items where id = new.item_id;
  end if;

  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  values (
    line_order,
    order_code,
    case tg_op when 'INSERT' then 'item_added' when 'UPDATE' then 'item_changed' else 'item_removed' end,
    jsonb_build_object(
      'item', jsonb_build_object('from', old_item, 'to', new_item),
      'size', jsonb_build_object('from', case when tg_op <> 'INSERT' then old.size end, 'to', case when tg_op <> 'DELETE' then new.size end),
      'quantity', jsonb_build_object('from', case when tg_op <> 'INSERT' then old.quantity end, 'to', case when tg_op <> 'DELETE' then new.quantity end)
    ),
    (select id from public.profiles where id = auth.uid())
  );
  return null;
end;
$$;

delete from supabase_migrations.schema_migrations where version = '20261204170000';
