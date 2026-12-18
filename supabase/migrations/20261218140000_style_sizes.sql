-- Sizes per style: one master list of sizes, in the order they're shown, and each style picks its own from it. Order
-- lines and order request lines must use a size of their item's style (a style with no sizes chosen allows them all).
-- Lines there are now keep their sizes, except one-size styles' lines, which move to that size.

-- The master list, in display order: kids, adult, waist, one size. Must match SIZES in src/lib/constants.ts.
create function private.sizes() returns text[] language sql immutable set search_path = '' as $$
  select array['2', '4', '6', '8', '10', '12', '14', '16',
               'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL',
               '30', '32', '34', '36',
               'One Size']::text[];
$$;
revoke all on function private.sizes() from public, anon;
grant execute on function private.sizes() to authenticated;

-- Each style's sizes, in the master list's order.
alter table public.styles add column sizes text[] not null default '{}' check (sizes <@ private.sizes());

update public.styles set sizes = array['2', '4', '6', '8', '10', '12', '14', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'] where name = 'Racer Jerseys';
update public.styles set sizes = array['One Size'] where name in ('Hats', 'Beanies');
update public.styles set sizes = array['30', '32', '34', '36'] where name = 'Boardshorts';
update public.styles set sizes = array['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'] where name in ('Cottons', 'Jackets', 'Polo Shirts');

-- The fixed size lists give way to the master list.
alter table public.order_items drop constraint order_items_size_check;
alter table public.order_items add constraint order_items_size_check check (size = any (private.sizes()));
alter table public.order_request_lines drop constraint order_request_lines_size_check;
alter table public.order_request_lines add constraint order_request_lines_size_check check (size = any (private.sizes()));
alter table public.athletes drop constraint athletes_top_size_check;
alter table public.athletes add constraint athletes_top_size_check check (top_size = any (private.sizes()));

-- A one-size style's lines take that size (hats entered as XS become One Size).
update public.order_items oi set size = s.sizes[1]
from public.items i join public.catalog_items c on c.id = i.catalog_item_id join public.styles s on s.id = c.style_id
where i.id = oi.item_id and cardinality(s.sizes) = 1 and oi.size <> s.sizes[1];
update public.order_request_lines l set size = s.sizes[1]
from public.items i join public.catalog_items c on c.id = i.catalog_item_id join public.styles s on s.id = c.style_id
where i.id = l.item_id and cardinality(s.sizes) = 1 and l.size <> s.sizes[1];

-- A new line, or a line given another item or size, must use one of its item's style's sizes.
create function private.check_line_size() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  style_name text;
  allowed text[];
begin
  select s.name, s.sizes into style_name, allowed
  from public.items i join public.catalog_items c on c.id = i.catalog_item_id join public.styles s on s.id = c.style_id
  where i.id = new.item_id;
  if cardinality(allowed) > 0 and not (new.size = any (allowed)) then
    raise exception 'Size % isn''t one of the % sizes: %.', new.size, style_name, array_to_string(allowed, ', ')
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_line_size() from public, anon, authenticated;
create trigger order_items_check_size before insert or update of item_id, size on public.order_items
  for each row execute function private.check_line_size();
create trigger order_request_lines_check_size before insert or update of item_id, size on public.order_request_lines
  for each row execute function private.check_line_size();

-- The order form's items carry their style's sizes.
drop function public.order_entry_items();
create function public.order_entry_items()
 returns table(id uuid, item_code text, name text, price_group_id uuid, image_id uuid, catalog_item_id uuid, item_name text,
   gender text, style_name text, style_position integer, item_position integer, style_sizes text[])
 language sql stable security definer set search_path to ''
as $function$
  select i.id, i.item_code, i.name, i.price_group_id,
         (select f.id from public.files f where f.item_id = i.id order by f.created_at desc limit 1),
         c.id, c.name, i.gender, s.name, s.position, c.position, s.sizes
  from public.items i
  join public.catalog_items c on c.id = i.catalog_item_id
  join public.styles s on s.id = c.style_id
  order by s.position, c.position, c.name,
    case i.gender when 'men' then 1 when 'women' then 2 when 'junior' then 3 else 4 end;
$function$;
revoke all on function public.order_entry_items() from public, anon;
grant execute on function public.order_entry_items() to authenticated;

-- Sending an order checks sizes against the master list (and each line's style, by the trigger above).
create or replace function public.submit_order_request(organization_name text, contact_name text, email text, phone text, notes text, file_name text, lines jsonb, website text default null::text, addon_ids uuid[] default '{}'::uuid[], needed_by date default null::date, race_date date default null::date, race_name text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
       or not (coalesce(l->>'size', '') = any (private.sizes()))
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
$function$;
