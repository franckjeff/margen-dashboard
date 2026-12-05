-- Rolls back 20261205120000_order_list_options.sql: order_list without the Hi-Vis and Heavyweight columns. Revert the
-- app commit first: its order lists ask for them. Run it before the prices rollback, which drops those columns.
begin;
drop view public.order_list;
create view public.order_list with (security_invoker = true) as
select
  o.id,
  o.margen_order_id,
  o.factory_order_id,
  o.organization_id,
  o.created_at,
  o.order_status,
  o.production_status,
  o.factory_id,
  o.estimated_ship_date,
  o.actual_ship_date,
  o.shipping_method,
  o.tracking_number,
  o.archived_at,
  o.organization_name,
  o.pieces,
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
revoke all on public.order_list from public, anon, authenticated;
grant select on public.order_list to authenticated;
delete from supabase_migrations.schema_migrations where version = '20261205120000';
commit;
