-- Undoes supabase/migrations/20261130230000_events.sql: events, and who goes to them, are lost. Revert the app commit
-- first, then run this as one transaction, MARGEN TEST first. It also forgets the migration, so it can be applied again
-- later.
begin;

drop table public.event_athletes;
drop table public.events;
drop function private.my_role();

delete from supabase_migrations.schema_migrations where version = '20261130230000';

commit;
