-- Undoes 20261215130000_task_notes_email_assignee: a note on a task emails only its creator again. Run this first,
-- then redeploy send-emails from the commit before (its template reads for_assignee, which is then simply absent).
begin;
create or replace function private.queue_task_note_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_id is not null
     and new.created_by is distinct from (select t.created_by from public.tasks t where t.id = new.task_id) then
    perform private.queue_task_creator_email('task_note_added', new.task_id, new.id);
  end if;
  return null;
end;
$$;
create or replace function private.task_email_details(task_id uuid, recipient_id uuid, note_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'task_id', t.id,
    'task_title', t.title,
    'body', coalesce(n.body, t.description),
    'due_date', t.due_date,
    'margen_order_id', o.margen_order_id,
    'project_name', pr.name,
    'written_by', coalesce(n.author_name, t.created_by_name),
    'assignee_name', (select coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email)
                      from public.profiles a where a.id = t.assignee_id),
    'first_name', (select p.first_name from public.profiles p where p.id = task_email_details.recipient_id))
  from public.tasks t
  left join public.orders o on o.id = t.order_id
  left join public.projects pr on pr.id = t.project_id
  left join public.notes n on n.id = task_email_details.note_id
  where t.id = task_email_details.task_id;
$$;
delete from supabase_migrations.schema_migrations where version = '20261215130000';
commit;
