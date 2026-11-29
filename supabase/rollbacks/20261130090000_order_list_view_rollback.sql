-- Undoes supabase/migrations/20261130090000_order_list_view.sql: removes the order_list view and the orders' piece
-- count, and puts back the computed fields the lists sorted and searched by before (as in 20261129190000_order_lists
-- and 20261129153000_list_summaries). Revert the app's commit first, since it reads the view. Run it as one
-- transaction on the database that has it (MARGEN TEST first); it also forgets the migration, so it can be applied
-- again later.

begin;

drop view public.order_list;
drop index public.orders_created_at_id_idx;
drop trigger order_items_count_pieces_added on public.order_items;
drop trigger order_items_count_pieces_changed on public.order_items;
drop trigger order_items_count_pieces_removed on public.order_items;
drop trigger orders_zz_count_pieces on public.orders;
drop function private.recount_order_pieces();
drop function private.count_order_pieces();
alter table public.orders drop column pieces;
drop collation public.natural_sort;

create function public.order_pieces(o public.orders) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(quantity), 0) from public.order_items where order_id = o.id
$$;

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

create function public.order_sort_organization(o public.orders) returns text
language sql stable set search_path = '' as $$
  select private.sort_key(coalesce((select name from public.organizations where id = o.organization_id), o.organization_name))
$$;

create function public.order_sort_factory(o public.orders) returns text
language sql stable set search_path = '' as $$
  select private.sort_key((select name from public.factories where id = o.factory_id))
$$;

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

revoke execute on function
  public.order_pieces(public.orders),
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
  public.order_pieces(public.orders),
  private.sort_key(text),
  public.order_sort_id(public.orders),
  public.order_sort_factory_order(public.orders),
  public.order_sort_organization(public.orders),
  public.order_sort_factory(public.orders),
  public.order_sort_status(public.orders),
  public.order_sort_production(public.orders),
  public.order_search(public.orders)
to authenticated;

delete from supabase_migrations.schema_migrations where version = '20261130090000';

commit;
