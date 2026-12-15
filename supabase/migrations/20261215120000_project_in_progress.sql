-- Projects get an "In progress" status, between Active and Done. In progress projects count as open everywhere
-- Active ones do: lists, the Dashboard, the 3-days-before-due email.
alter table public.projects drop constraint projects_status_check;
alter table public.projects add constraint projects_status_check
  check (status = any (array['active', 'in_progress', 'done', 'archived']));

create or replace function private.queue_project_due_soon_emails()
returns void
language sql
security definer
set search_path = ''
as $$
  select private.queue_project_email('project_due_soon', p.id, private.project_managers(p.id))
  from public.projects p
  where p.status in ('active', 'in_progress') and p.due_date = current_date + 3;
$$;
