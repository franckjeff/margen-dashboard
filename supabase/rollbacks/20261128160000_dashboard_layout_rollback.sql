-- Undoes supabase/migrations/20261128160000_dashboard_layout.sql: everyone's Dashboard goes back to the usual
-- layout, and their arrangements are deleted. Run it as one transaction on the database that has it (MARGEN TEST
-- first); it also forgets the migration, so it can be applied again later.

begin;

drop function public.set_my_dashboard_layout(jsonb);
alter table public.profiles drop column dashboard_layout;

delete from supabase_migrations.schema_migrations where version = '20261128160000';

commit;
