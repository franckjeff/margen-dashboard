-- Undoes 20261208150000_remove_unused_pictures.sql: pictures no longer in their text are kept again. Run it before
-- the files rollback. The app works with or without it.
begin;
select cron.unschedule('remove-abandoned-pictures');
drop function private.remove_abandoned_pictures();
drop trigger tasks_remove_unused_pictures on public.tasks;
drop trigger calls_remove_unused_pictures on public.calls;
drop function private.remove_unused_task_pictures();
drop function private.remove_unused_call_pictures();
delete from supabase_migrations.schema_migrations where version = '20261208150000';
commit;
