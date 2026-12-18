-- Task numbers: every task gets a short number (1, 2, 3…), so a link reads /tasks/42 rather than a long ID. The
-- tasks there are now are numbered in the order they were made. A task keeps its number; old links keep working.

alter table public.tasks add column number bigint;
create sequence public.tasks_number_seq owned by public.tasks.number;
-- Numbering them isn't a change to the tasks: no history, no emails, and "updated" stays as it was.
alter table public.tasks disable trigger user;
update public.tasks t set number = x.n
from (select id, row_number() over (order by created_at, id) as n from public.tasks) x
where x.id = t.id;
alter table public.tasks enable trigger user;
select setval('public.tasks_number_seq', coalesce((select max(number) from public.tasks), 0) + 1, false);
alter table public.tasks alter column number set default nextval('public.tasks_number_seq');
alter table public.tasks alter column number set not null;
alter table public.tasks add constraint tasks_number_key unique (number);
grant usage on sequence public.tasks_number_seq to authenticated;

-- A task's number never changes.
create function private.keep_task_number() returns trigger language plpgsql set search_path = '' as $$
begin
  new.number := old.number;
  return new;
end;
$$;
create trigger tasks_keep_number before update of number on public.tasks
  for each row execute function private.keep_task_number();

-- Task emails link to the task by its number.
create or replace function private.task_email_details(task_id uuid, recipient_id uuid, note_id uuid default null::uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'task_id', t.id,
    'task_number', t.number,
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
$function$;
