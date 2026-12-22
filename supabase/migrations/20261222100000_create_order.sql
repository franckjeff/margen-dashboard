-- One form creates orders: Submit an order (#/order). Clubs send a request from it, as before; an admin creates the
-- order itself, with its items and add-ons, in this one all-or-nothing step (it replaces the separate New order
-- window). The usual rules on order lines (the item's style sizes, custom names only where names are printed) apply
-- through the order_items triggers. An order can still be made with no items yet. What the admin typed in Notes
-- becomes the order's first note.
create function public.create_order(
  margen_order_id text,
  organization_id uuid default null,
  addon_ids uuid[] default '{}',
  needed_by date default null,
  race_date date default null,
  race_name text default null,
  lines jsonb default '[]',
  note text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_order uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can create orders.' using errcode = '42501';
  end if;
  if coalesce(btrim(margen_order_id), '') = '' then
    raise exception 'Enter a Margen order ID.';
  end if;
  if exists (select 1 from public.orders o where o.margen_order_id = btrim(create_order.margen_order_id)) then
    raise exception 'There''s already an order %.', btrim(create_order.margen_order_id);
  end if;
  if jsonb_typeof(coalesce(lines, '[]')) is distinct from 'array' then
    raise exception 'The order''s items weren''t readable.';
  end if;
  if jsonb_array_length(coalesce(lines, '[]')) > 500 then
    raise exception 'An order can have at most 500 lines.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(lines, '[]')) l
    where not exists (select 1 from public.items i where i.id::text = l->>'item_id')
       or case when l->>'quantity' ~ '^[0-9]{1,5}$' then (l->>'quantity')::integer < 1 else true end
  ) then
    raise exception 'Some lines have an unknown item, or a quantity that isn''t a whole number from 1 to 99999.';
  end if;
  if length(btrim(coalesce(note, ''))) > 5000 then
    raise exception 'The notes can be at most 5000 characters.';
  end if;

  insert into public.orders (margen_order_id, organization_id, addon_ids, needed_by, race_date, race_name)
  values (
    btrim(create_order.margen_order_id),
    create_order.organization_id,
    coalesce(create_order.addon_ids, '{}'),
    create_order.needed_by,
    create_order.race_date,
    nullif(btrim(create_order.race_name), '')
  )
  returning id into new_order;

  -- The same item, size and name typed twice is one line.
  insert into public.order_items (order_id, item_id, size, custom_name, quantity)
  select new_order, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(coalesce(lines, '[]')) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');

  if coalesce(btrim(note), '') <> '' then
    insert into public.notes (order_id, body) values (new_order, btrim(note));
  end if;
  return new_order;
end;
$$;

revoke execute on function public.create_order(text, uuid, uuid[], date, date, text, jsonb, text) from public, anon;
grant execute on function public.create_order(text, uuid, uuid[], date, date, text, jsonb, text) to authenticated;
