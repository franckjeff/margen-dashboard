-- Undoes 20261214190000_order_delivery_from_organization.sql. Revert the app commit first: the app reads
-- orders.delivery_from_organization. Delivery details already copied onto orders stay on them.
begin;
drop trigger if exists contacts_delivery_changed on public.contacts;
drop function if exists private.contact_delivery_changed();
drop trigger if exists organizations_delivery_changed on public.organizations;
drop function if exists private.organization_delivery_changed();
drop function if exists private.follow_organization_delivery(uuid);
drop trigger if exists orders_a_fill_delivery on public.orders;
drop function if exists private.fill_order_delivery();
drop function if exists private.organization_delivery(uuid);
alter table public.orders drop column if exists delivery_from_organization;
delete from supabase_migrations.schema_migrations where version = '20261214190000';
commit;
