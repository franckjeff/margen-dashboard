-- Marketing users see every project and task. They still change only the projects they own, made or are a Delegate
-- Admin of (and those projects' tasks), the tasks they're given, and only admins delete a project. On any project they
-- can read its notes, calls (already open to them), history and Delegate Admins, and add notes.

create policy "Marketing users read all projects" on public.projects
  for select to authenticated
  using ((select private.is_marketing()));

create policy "Marketing users read all tasks" on public.tasks
  for select to authenticated
  using ((select private.is_marketing()));

create policy "Marketing users read all Delegate Admins" on public.project_delegates
  for select to authenticated
  using ((select private.is_marketing()));

create policy "Marketing users read project notes" on public.notes
  for select to authenticated
  using (project_id is not null and (select private.is_marketing()));

create policy "Marketing users add project notes" on public.notes
  for insert to authenticated
  with check (created_by = (select auth.uid()) and project_id is not null and (select private.is_marketing()));

create policy "Marketing users read project history" on public.record_events
  for select to authenticated
  using (project_id is not null and (select private.is_marketing()));
