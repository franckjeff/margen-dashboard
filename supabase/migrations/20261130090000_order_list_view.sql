-- Faster order lists. The lists sorted and searched by computed fields of orders (20261129190000_order_lists.sql),
-- which the database ran once per order, as separate function calls: with 20,000 orders, sorting a list or searching
-- took 0.5 to 3 seconds. Now:
-- - order_list is a view of orders with the columns the lists sort and search by. The database works them out in the
--   same query, so sorting or searching every order on a list takes milliseconds. It runs with the user's own rights
--   (security_invoker), so a factory or client user sees only their own orders, and sorts and searches only by the
--   names they can already read: a factory never by the client's organization.
-- - orders.pieces keeps each order's piece count, updated whenever its lines change, instead of adding the lines up
--   each time an order is listed.
-- - IDs and names sort with numbers by value (2026_2 before 2026_10), in any case, by the natural_sort collation.

-- Sorts text with each run of digits as a number, and upper and lower case together.
create collation public.natural_sort (provider = icu, locale = 'und-u-kn-true');

-- Each order's piece count: the sum of its lines' quantities.
alter table public.orders add column pieces bigint not null default 0;

update public.orders o
set pieces = l.pieces
from (select order_id, sum(quantity) pieces from public.order_items group by order_id) l
where l.order_id = o.id;

-- Whoever writes an order, its piece count is worked out from its lines, so it can't be set by hand. Named to run
-- after the other checks (triggers run in name order), so a factory user's change is checked before this.
create function private.count_order_pieces() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.pieces := coalesce((select sum(quantity) from public.order_items where order_id = new.id), 0);
  return new;
end;
$$;

create trigger orders_zz_count_pieces
before insert or update on public.orders
for each row execute function private.count_order_pieces();

-- When lines are added, changed or removed, their orders count their pieces again (by the trigger above). Once per
-- change, however many lines it touched.
create function private.recount_order_pieces() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    update public.orders set pieces = 0 where id in (select order_id from new_lines);
  end if;
  if tg_op in ('UPDATE', 'DELETE') then
    update public.orders set pieces = 0 where id in (select order_id from old_lines);
  end if;
  return null;
end;
$$;

create trigger order_items_count_pieces_added
after insert on public.order_items
referencing new table as new_lines
for each statement execute function private.recount_order_pieces();

create trigger order_items_count_pieces_changed
after update on public.order_items
referencing old table as old_lines new table as new_lines
for each statement execute function private.recount_order_pieces();

create trigger order_items_count_pieces_removed
after delete on public.order_items
referencing old table as old_lines
for each statement execute function private.recount_order_pieces();

revoke execute on function private.count_order_pieces(), private.recount_order_pieces() from public, anon, authenticated;

-- The order lists. Each sort_* column is what the list sorts a column by; search_text is what the search box
-- matches, in lower case: the order's IDs, organization, factory and statuses as the lists show them. The status
-- order and labels must match ORDER_STATUSES and PRODUCTION_STATUSES in src/lib/constants.ts. No production status
-- (not started) is empty, so it sorts last. order_has_contact_email is as for orders (20261129153000_list_summaries).
create view public.order_list with (security_invoker = true) as
select
  o.*,
  o.margen_order_id collate public.natural_sort as sort_id,
  o.factory_order_id collate public.natural_sort as sort_factory_order,
  -- The organization's name, or the one the order kept when its organization was deleted.
  coalesce((select g.name from public.organizations g where g.id = o.organization_id), o.organization_name) collate public.natural_sort as sort_organization,
  (select f.name from public.factories f where f.id = o.factory_id) collate public.natural_sort as sort_factory,
  array_position(array['received', 'accepted', 'in_production', 'shipped', 'cancelled'], o.order_status) as sort_status,
  array_position(array['received', 'accepted', 'artwork_in_progress', 'in_printing_queue', 'sewing', 'trimming', 'shipped'], o.production_status) as sort_production,
  exists (
    select 1
    from public.organization_contacts l
    join public.contacts c on c.id = l.contact_id
    where l.organization_id = o.organization_id and l.is_default and coalesce(c.email, '') <> ''
  ) as order_has_contact_email,
  lower(concat_ws(' ',
    o.margen_order_id,
    o.factory_order_id,
    coalesce((select g.name from public.organizations g where g.id = o.organization_id), o.organization_name),
    (select f.name from public.factories f where f.id = o.factory_id),
    case o.order_status
      when 'received' then 'Received'
      when 'accepted' then 'Accepted'
      when 'in_production' then 'In production'
      when 'shipped' then 'Shipped'
      when 'cancelled' then 'Cancelled'
    end,
    case coalesce(o.production_status, '')
      when '' then 'Not started'
      when 'received' then 'Received'
      when 'accepted' then 'Accepted'
      when 'artwork_in_progress' then 'Artwork in progress'
      when 'in_printing_queue' then 'In printing queue'
      when 'sewing' then 'Sewing'
      when 'trimming' then 'Trimming'
      when 'shipped' then 'Shipped'
    end
  )) as search_text
from public.orders o;

-- Only signed-in users read it, and nobody writes through it: orders are changed in orders.
revoke all on public.order_list from public, anon, authenticated;
grant select on public.order_list to authenticated;

-- The lists, the reports and the record pages load orders newest first, page after page.
create index orders_created_at_id_idx on public.orders (created_at desc, id);

-- The computed fields the lists used before. order_has_contact_email stays, for an order's own page.
drop function public.order_sort_id(public.orders);
drop function public.order_sort_factory_order(public.orders);
drop function public.order_sort_organization(public.orders);
drop function public.order_sort_factory(public.orders);
drop function public.order_sort_status(public.orders);
drop function public.order_sort_production(public.orders);
drop function public.order_search(public.orders);
drop function public.order_pieces(public.orders);
drop function private.sort_key(text);
