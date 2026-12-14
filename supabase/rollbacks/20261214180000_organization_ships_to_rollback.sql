-- Undoes 20261214180000_organization_ships_to.sql. Revert the app commit first: the app reads ship_to_contact_id.
begin;
drop trigger if exists keep_shipped_delivery on public.orders;
drop function if exists private.keep_shipped_delivery();
drop trigger if exists limit_club_organization_changes on public.organizations;
drop function if exists private.limit_club_organization_changes();
drop policy if exists "Club users change their organization's address" on public.organizations;
drop trigger if exists clear_ship_to_contact on public.organization_contacts;
drop function if exists private.clear_ship_to_contact();
drop trigger if exists check_ship_to_contact on public.organizations;
drop function if exists private.check_ship_to_contact();
alter table public.organizations drop column if exists ship_to_contact_id;
delete from supabase_migrations.schema_migrations where version = '20261214180000';
commit;
