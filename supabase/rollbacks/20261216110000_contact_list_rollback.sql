-- Undoes 20261216110000_contact_list. Revert the app commit first (the Contacts list reads contact_list).
begin;
drop index if exists public.contacts_country_state_idx;
drop function public.contact_places();
drop view public.contact_list;
delete from supabase_migrations.schema_migrations where version = '20261216110000';
commit;
