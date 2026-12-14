-- Undoes 20261214130000_bug_report_pictures. Revert the app commit first. Bug reports' pictures are removed (and
-- queued for deletion from R2).

delete from public.files where bug_report_id is not null;

drop policy "People who can see the call, task or bug report see its pictures" on public.files;
drop policy "People who edit the text add its pictures" on public.files;
drop policy "People who edit the text remove its pictures" on public.files;

alter table public.files drop constraint files_one_parent;
alter table public.files drop column bug_report_id;
alter table public.files add constraint files_one_parent check (num_nonnulls(call_id, task_id) = 1);

create policy "People who can see the call or task see its pictures" on public.files
  for select to authenticated
  using (
    (call_id is not null and exists (select 1 from public.calls c where c.id = files.call_id))
    or (task_id is not null and exists (select 1 from public.tasks t where t.id = files.task_id))
  );
create policy "People who edit the text add its pictures" on public.files
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (
      (call_id is not null and (select private.is_call_user()) and exists (select 1 from public.calls c where c.id = files.call_id))
      or (task_id is not null and (select private.is_admin()) and exists (select 1 from public.tasks t where t.id = files.task_id))
    )
  );
create policy "People who edit the text remove its pictures" on public.files
  for delete to authenticated
  using (
    (call_id is not null and (select private.is_call_user()))
    or (task_id is not null and (select private.is_admin()))
  );

delete from supabase_migrations.schema_migrations where version = '20261214130000';
