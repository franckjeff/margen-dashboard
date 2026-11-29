-- Undoes supabase/migrations/20261129210000_my_order_counts.sql: removes the factory and client Dashboards' order
-- counts. Revert the app's commit first, since it reads them. Run it as one transaction on the database that has it
-- (MARGEN TEST first); it also forgets the migration, so it can be applied again later.

begin;

drop function public.my_order_counts();

delete from supabase_migrations.schema_migrations where version = '20261129210000';

commit;
