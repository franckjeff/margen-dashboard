-- The order lists (New, In Production, Shipped, Cancelled & Archived) are searched, sorted and loaded a page at a
-- time by the database, instead of loading every order into the browser. These are the columns they sort and
-- search by, as computed fields of orders (see 20261129153000_list_summaries.sql): e.g.
-- orders?order=order_sort_organization.asc&order_search=ilike.*lanakila*. They run with the caller's rights, so a
-- factory or client user sorts and searches only by what they can already read.

-- A text's sort key: lower case, with each run of digits padded so that numbers sort by value (2026_2 before
-- 2026_10), as the lists sorted them in the browser.
create function private.sort_key(value text) returns text
language sql immutable set search_path = '' as $$
  select string_agg(case when m[1] ~ '^[0-9]' then lpad(m[1], greatest(12, length(m[1])), '0') else lower(m[1]) end, '' order by n)
  from regexp_matches(value, '[0-9]+|[^0-9]+', 'g') with ordinality as t(m, n)
$$;

create function public.order_sort_id(o public.orders) returns text
language sql stable set search_path = '' as $$
  select private.sort_key(o.margen_order_id)
$$;

create function public.order_sort_factory_order(o public.orders) returns text
language sql stable set search_path = '' as $$
  select private.sort_key(o.factory_order_id)
$$;

-- The organization's name, or the one the order kept when its organization was deleted.
create function public.order_sort_organization(o public.orders) returns text
language sql stable set search_path = '' as $$
  select private.sort_key(coalesce((select name from public.organizations where id = o.organization_id), o.organization_name))
$$;

create function public.order_sort_factory(o public.orders) returns text
language sql stable set search_path = '' as $$
  select private.sort_key((select name from public.factories where id = o.factory_id))
$$;

-- Statuses sort in the order an order goes through them, not A to Z. Must match ORDER_STATUSES and
-- PRODUCTION_STATUSES in src/lib/constants.ts. No production status (not started) is empty, so it sorts last.
create function public.order_sort_status(o public.orders) returns integer
language sql stable set search_path = '' as $$
  select array_position(array['received', 'accepted', 'in_production', 'shipped', 'cancelled'], o.order_status)
$$;

create function public.order_sort_production(o public.orders) returns integer
language sql stable set search_path = '' as $$
  select array_position(
    array['received', 'accepted', 'artwork_in_progress', 'in_printing_queue', 'sewing', 'trimming', 'shipped'],
    o.production_status
  )
$$;

-- What the search box matches, in lower case: the order's IDs, organization, factory and statuses as the lists
-- show them. The status labels must match ORDER_STATUSES and PRODUCTION_STATUSES in src/lib/constants.ts.
create function public.order_search(o public.orders) returns text
language sql stable set search_path = '' as $$
  select lower(concat_ws(' ',
    o.margen_order_id,
    o.factory_order_id,
    coalesce((select name from public.organizations where id = o.organization_id), o.organization_name),
    (select name from public.factories where id = o.factory_id),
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
  ))
$$;

-- Only signed-in users read these, as columns; nobody needs them before signing in.
revoke execute on function
  private.sort_key(text),
  public.order_sort_id(public.orders),
  public.order_sort_factory_order(public.orders),
  public.order_sort_organization(public.orders),
  public.order_sort_factory(public.orders),
  public.order_sort_status(public.orders),
  public.order_sort_production(public.orders),
  public.order_search(public.orders)
from public, anon;

grant execute on function
  private.sort_key(text),
  public.order_sort_id(public.orders),
  public.order_sort_factory_order(public.orders),
  public.order_sort_organization(public.orders),
  public.order_sort_factory(public.orders),
  public.order_sort_status(public.orders),
  public.order_sort_production(public.orders),
  public.order_search(public.orders)
to authenticated;
