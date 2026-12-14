-- Undoes 20261214170000_labels.sql: removes labels from projects and tasks, and every label.
-- Revert the app commit first: the app reads these tables.
begin;
drop function if exists public.set_labels(uuid, uuid, uuid[]);
drop table if exists public.task_labels;
drop table if exists public.project_labels;
drop table if exists public.labels;
delete from supabase_migrations.schema_migrations where version = '20261214170000';
commit;
