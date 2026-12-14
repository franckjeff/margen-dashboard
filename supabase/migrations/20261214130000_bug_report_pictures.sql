-- Pictures on bug reports: whoever reports a bug can add screenshots to it, kept like the pictures in calls and
-- tasks (in R2, through the files function). They're seen by whoever can see the report: its reporter and admins.
-- Admins can remove them; deleting a report removes its pictures (files_remember_removed queues them for R2).
--
-- To undo it: supabase/rollbacks/20261214130000_bug_report_pictures_rollback.sql.

alter table public.files add column bug_report_id uuid references public.bug_reports (id) on delete cascade;
create index files_bug_report_id_idx on public.files (bug_report_id);

alter table public.files drop constraint files_one_parent;
alter table public.files add constraint files_one_parent check (num_nonnulls(call_id, task_id, bug_report_id) = 1);

drop policy "People who can see the call or task see its pictures" on public.files;
drop policy "People who edit the text add its pictures" on public.files;
drop policy "People who edit the text remove its pictures" on public.files;

create policy "People who can see the call, task or bug report see its pictures" on public.files
  for select to authenticated
  using (
    (call_id is not null and exists (select 1 from public.calls c where c.id = files.call_id))
    or (task_id is not null and exists (select 1 from public.tasks t where t.id = files.task_id))
    or (bug_report_id is not null and exists (select 1 from public.bug_reports b where b.id = files.bug_report_id))
  );

create policy "People who edit the text add its pictures" on public.files
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (
      (call_id is not null and (select private.is_call_user()) and exists (select 1 from public.calls c where c.id = files.call_id))
      or (task_id is not null and (select private.is_admin()) and exists (select 1 from public.tasks t where t.id = files.task_id))
      -- A bug report's pictures: added by the person who reported it, or an admin.
      or (bug_report_id is not null and exists (
            select 1 from public.bug_reports b
            where b.id = files.bug_report_id and (b.reported_by = (select auth.uid()) or (select private.is_admin()))))
    )
  );

create policy "People who edit the text remove its pictures" on public.files
  for delete to authenticated
  using (
    (call_id is not null and (select private.is_call_user()))
    or (task_id is not null and (select private.is_admin()))
    or (bug_report_id is not null and (select private.is_admin()))
  );
