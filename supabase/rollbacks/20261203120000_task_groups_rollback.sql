-- Undoes 20261203120000_task_groups.sql: everyone's task groups are lost. The tasks themselves stay.
-- Revert the app commit first, so the live app stops reading the groups.

begin;
drop table if exists public.task_group_tasks;
drop table if exists public.task_groups;
delete from supabase_migrations.schema_migrations where version = '20261203120000';
commit;
