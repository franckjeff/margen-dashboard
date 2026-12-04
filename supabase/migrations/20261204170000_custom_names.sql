-- Custom names: a name printed on the jersey, given to a line of an order or an order request (an item, a size and a
-- quantity). Lines without a name are as before.
--
-- An order can now have the same item and size several times, once per name, plus once without a name; adding the
-- same item, size and name again still adds to that line. A name is up to 40 characters, with no spaces around it.
-- Order requests from the Submit an order page carry the names, and turning a request into an order keeps them. The
-- order history records name changes with the line's other changes.
--
-- To undo: supabase/rollbacks/20261204170000_custom_names_rollback.sql.

-- Order lines.
alter table public.order_items
  add column custom_name text check (custom_name is null or (custom_name = btrim(custom_name) and length(custom_name) between 1 and 40));
alter table public.order_items drop constraint order_items_one_line_per_size;
alter table public.order_items
  add constraint order_items_one_line_per_size_and_name unique nulls not distinct (order_id, item_id, size, custom_name);
comment on column public.order_items.custom_name is 'The name printed on these pieces, or null for none.';

-- Order request lines.
alter table public.order_request_lines
  add column custom_name text check (custom_name is null or (custom_name = btrim(custom_name) and length(custom_name) between 1 and 40));
alter table public.order_request_lines drop constraint order_request_lines_one_per_size;
alter table public.order_request_lines
  add constraint order_request_lines_one_per_size_and_name unique nulls not distinct (request_id, item_id, size, custom_name);
comment on column public.order_request_lines.custom_name is 'The name printed on these pieces, or null for none.';

-- Order requests: each line may have a custom_name; lines with the same item, size and name are added together.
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
  if exists (select 1 from jsonb_array_elements(lines) l where length(btrim(coalesce(l->>'custom_name', ''))) > 40) then
    raise exception 'A custom name can be at most 40 characters.';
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

  insert into public.order_request_lines (request_id, item_id, size, custom_name, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');
end;
$$;

-- Turning a request into an order keeps the lines' names.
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

  insert into public.order_items (order_id, item_id, size, custom_name, quantity)
  select new_order, l.item_id, l.size, l.custom_name, l.quantity
  from public.order_request_lines l
  where l.request_id = convert_order_request.request_id;

  update public.order_requests r set status = 'converted', order_id = new_order where r.id = request_id;
  return new_order;
end;
$$;

-- The order history: a line's name is recorded with its item, size and quantity.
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

  if tg_op = 'UPDATE' and (new.item_id, new.size, new.quantity, new.order_id, new.custom_name) is not distinct from (old.item_id, old.size, old.quantity, old.order_id, old.custom_name) then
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
      'quantity', jsonb_build_object('from', case when tg_op <> 'INSERT' then old.quantity end, 'to', case when tg_op <> 'DELETE' then new.quantity end),
      'custom_name', jsonb_build_object('from', case when tg_op <> 'INSERT' then old.custom_name end, 'to', case when tg_op <> 'DELETE' then new.custom_name end)
    ),
    (select id from public.profiles where id = auth.uid())
  );
  return null;
end;
$$;
