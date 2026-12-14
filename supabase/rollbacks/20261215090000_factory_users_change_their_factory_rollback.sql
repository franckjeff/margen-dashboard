-- Undo 20261215090000_factory_users_change_their_factory. Revert the app commit first (it offers Edit), then run this.
drop trigger if exists limit_factory_user_changes on public.factories;
drop function if exists private.limit_factory_user_changes();
drop policy if exists "Factory users change their factory" on public.factories;
delete from supabase_migrations.schema_migrations where version = '20261215090000';
