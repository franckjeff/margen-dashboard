-- Undo 20261214200000_marketing_sees_all_projects: Marketing users again see only the projects they manage or have a
-- task in, and only their own tasks. Revert the app commit first (it shows these to them), then run this.
drop policy if exists "Marketing users read all projects" on public.projects;
drop policy if exists "Marketing users read all tasks" on public.tasks;
drop policy if exists "Marketing users read all Delegate Admins" on public.project_delegates;
drop policy if exists "Marketing users read project notes" on public.notes;
drop policy if exists "Marketing users add project notes" on public.notes;
drop policy if exists "Marketing users read project history" on public.record_events;
delete from supabase_migrations.schema_migrations where version = '20261214200000';
