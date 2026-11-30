-- Undoes supabase/migrations/20261130220000_athlete_history.sql: athletes stop keeping a history, and the history so
-- far is lost. Revert the app commit first, then run this as one transaction, MARGEN TEST first. It also forgets the
-- migration, so it can be applied again later.
begin;

drop trigger athletes_audit on public.athletes;
drop function private.log_athlete_event();
drop table public.athlete_events;

delete from supabase_migrations.schema_migrations where version = '20261130220000';

commit;
