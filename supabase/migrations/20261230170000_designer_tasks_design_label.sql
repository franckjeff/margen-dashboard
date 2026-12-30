-- A task given to a Designer always carries the Design label (labels.purpose = 'design'), whoever gives it and however:
-- the label is added when a Designer is given the task, and kept while they have it. It isn't taken off when the task
-- goes to someone else: its design and reviews stay with it. Tasks Designers already have aren't changed.

-- The Design label, when this task's person is a Designer; null otherwise.
create function private.designer_label(task uuid) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.id
  from public.tasks t
  join public.profiles p on p.id = t.assignee_id and p.role = 'designer'
  join public.labels l on l.purpose = 'design'
  where t.id = task;
$$;
revoke execute on function private.designer_label(uuid) from public, anon;
grant execute on function private.designer_label(uuid) to authenticated;

-- Puts it on a task a Designer has.
create function private.keep_design_label(task uuid) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.task_labels (task_id, label_id)
  select task, private.designer_label(task) where private.designer_label(task) is not null
  on conflict do nothing;
$$;
revoke execute on function private.keep_design_label(uuid) from public, anon;
grant execute on function private.keep_design_label(uuid) to authenticated;

create function private.tag_designer_task() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id then
    perform private.keep_design_label(new.id);
  end if;
  return null;
end;
$$;

create trigger tasks_tag_designer
  after insert or update of assignee_id on public.tasks
  for each row execute function private.tag_designer_task();

create or replace function public.set_labels(project_id uuid, task_id uuid, label_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  wanted uuid[] := coalesce(label_ids, '{}');
begin
  if (set_labels.project_id is null) = (set_labels.task_id is null) then
    raise exception 'Give either a project or a task.';
  end if;
  if set_labels.project_id is not null then
    delete from public.project_labels pl where pl.project_id = set_labels.project_id and not (pl.label_id = any (wanted));
    insert into public.project_labels (project_id, label_id)
    select set_labels.project_id, l from unnest(wanted) l on conflict do nothing;
  else
    -- A Designer's task keeps the Design label, and one an automation has the Automation label.
    delete from public.task_labels tl
    where tl.task_id = set_labels.task_id and not (tl.label_id = any (wanted))
      and tl.label_id is distinct from private.designer_label(set_labels.task_id);
    insert into public.task_labels (task_id, label_id)
    select set_labels.task_id, l from unnest(wanted) l on conflict do nothing;
    perform private.keep_automation_label(set_labels.task_id);
    perform private.keep_design_label(set_labels.task_id);
  end if;
end;
$$;
