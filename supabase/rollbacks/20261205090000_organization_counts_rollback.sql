-- Rolls back 20261205090000_organization_counts.sql. Revert the app commit first: it asks for this function.
begin;
drop function if exists public.organization_counts();
delete from supabase_migrations.schema_migrations where version = '20261205090000';
commit;
