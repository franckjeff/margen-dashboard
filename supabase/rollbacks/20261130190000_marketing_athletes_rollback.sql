-- Undoes supabase/migrations/20261130190000_marketing_athletes.sql: Marketing accounts lose the Athletes page again.
-- Athletes and notes they added stay. Revert the app commit first, then run this as one transaction, MARGEN TEST
-- first. It also forgets the migration, so it can be applied again later.
begin;

drop policy "Marketing users read athletes" on public.athletes;
drop policy "Marketing users add athletes" on public.athletes;
drop policy "Marketing users edit athletes" on public.athletes;
drop policy "Marketing users read athlete notes" on public.notes;
drop policy "Marketing users add athlete notes" on public.notes;
drop policy "Marketing users delete their own athlete notes" on public.notes;
drop function private.is_marketing();

delete from supabase_migrations.schema_migrations where version = '20261130190000';

commit;
