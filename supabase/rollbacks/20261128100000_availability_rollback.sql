-- Undoes supabase/migrations/20261128100000_availability.sql: removes Availability completely.
--
-- Deletes everyone's free times. Run it as one transaction on the database that has Availability
-- (MARGEN TEST first); it also forgets the migration, so it can be applied again later.

begin;

drop function public.set_my_availability(timestamptz, timestamptz, jsonb);
drop table public.availability_blocks;

delete from supabase_migrations.schema_migrations where version = '20261128100000';

commit;
