-- Undoes 20261218090000_place_names.sql: countries and states are saved as typed again. The names it wrote in full
-- (e.g. a contact's "USA, HI" now "United States, Hawaii") stay written in full.
begin;
drop trigger if exists normalize_places on public.contacts;
drop trigger if exists normalize_places on public.organizations;
drop trigger if exists normalize_places on public.factories;
drop trigger if exists normalize_places on public.leads;
drop trigger if exists normalize_places on public.events;
drop trigger if exists normalize_places on public.orders;
drop function if exists private.normalize_places();
drop function if exists private.normalize_us_state(text);
drop function if exists private.normalize_country(text);
delete from supabase_migrations.schema_migrations where version = '20261218090000';
commit;
