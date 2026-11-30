-- Undoes supabase/migrations/20261130200000_athlete_accounts.sql: Athlete accounts lose their athlete page and their
-- link to it. Athletes stay. Revert the app commit first, then run this as one transaction, MARGEN TEST first. It
-- also forgets the migration, so it can be applied again later.
begin;

drop policy "Athlete users read their athlete" on public.athletes;
drop policy "Athlete users edit their athlete" on public.athletes;
drop function private.my_athlete();
alter table public.profiles drop column athlete_id;

delete from supabase_migrations.schema_migrations where version = '20261130200000';

commit;
