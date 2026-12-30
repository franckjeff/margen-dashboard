-- Documents on tasks: besides the pictures in its description, a task can carry the documents a bug report can (PDF,
-- Excel, CSV, Word or plain text), listed under its description. The rules on who adds, sees and removes a task's
-- pictures cover them too. They're stored with the task's pictures, under tasks/<task>/<file>.<ext>.

alter table public.files drop constraint files_content_type_check;
alter table public.files add constraint files_content_type_check check (
  content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
  or ((bug_report_id is not null or task_id is not null) and content_type in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'))
);

-- A document is never in the description's text, so the two cleanups of pictures that aren't there leave it alone.
create or replace function private.remove_unused_task_pictures()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.files f
  where f.task_id = new.id
    and f.design_review_id is null
    and f.content_type like 'image/%'
    and (f.uploaded_by = (select auth.uid()) or f.created_at < now() - interval '1 hour')
    and position(f.id::text in coalesce(new.description, '')) = 0;
  return null;
end;
$$;

create or replace function private.remove_abandoned_pictures()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.files f
    where f.created_at < now() - interval '1 day'
      and (f.call_id is not null or f.task_id is not null)
      and f.design_review_id is null
      and f.content_type like 'image/%'
      and not exists (
        select 1 from public.calls c where c.id = f.call_id and position(f.id::text in coalesce(c.transcript, '')) > 0
      )
      and not exists (
        select 1 from public.tasks t where t.id = f.task_id and position(f.id::text in coalesce(t.description, '')) > 0
      )
    returning 1
  )
  select count(*)::integer from gone;
$$;
