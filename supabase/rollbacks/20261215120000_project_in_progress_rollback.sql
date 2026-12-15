-- Undoes 20261215120000_project_in_progress. Revert the app commit first, so nothing offers In progress any more.
-- In progress projects go back to Active.
begin;
update public.projects set status = 'active' where status = 'in_progress';
alter table public.projects drop constraint projects_status_check;
alter table public.projects add constraint projects_status_check
  check (status = any (array['active', 'done', 'archived']));
create or replace function private.queue_project_due_soon_emails()
returns void
language sql
security definer
set search_path = ''
as $$
  select private.queue_project_email('project_due_soon', p.id, private.project_managers(p.id))
  from public.projects p
  where p.status = 'active' and p.due_date = current_date + 3;
$$;
delete from supabase_migrations.schema_migrations where version = '20261215120000';
commit;
