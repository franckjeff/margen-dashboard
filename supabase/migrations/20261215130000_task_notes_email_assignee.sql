-- A note on a task emails both the person who gave the task and the person it's for, never the note's author (bug
-- report: a Designer wasn't told when an admin added a note to their task). Before, only the task's creator was
-- emailed. The email tells the person it's for that it's their task (for_assignee in the details).
create or replace function private.queue_task_note_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_id is null then
    return null;
  end if;
  insert into public.email_outbox (kind, task_id, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select 'task_note_added', t.id, new.id, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.tasks t
  join public.profiles p on p.id in (t.created_by, t.assignee_id)
  where t.id = new.task_id
    and p.role in ('admin', 'marketing', 'factory', 'designer') and p.disabled_at is null
    and p.id is distinct from new.created_by
    and p.id is distinct from auth.uid()
  on conflict do nothing;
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
    'for_assignee', task_email_details.recipient_id is not distinct from t.assignee_id
                    and task_email_details.recipient_id is distinct from t.created_by,
    'first_name', (select p.first_name from public.profiles p where p.id = task_email_details.recipient_id))
  from public.tasks t
  left join public.orders o on o.id = t.order_id
  left join public.projects pr on pr.id = t.project_id
  left join public.notes n on n.id = task_email_details.note_id
  where t.id = task_email_details.task_id;
$$;
