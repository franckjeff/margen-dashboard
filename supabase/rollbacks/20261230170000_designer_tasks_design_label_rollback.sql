-- Undoes 20261230170000_designer_tasks_design_label.sql. Labels it added stay on their tasks.
drop trigger tasks_tag_designer on public.tasks;
drop function private.tag_designer_task();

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
    delete from public.task_labels tl where tl.task_id = set_labels.task_id and not (tl.label_id = any (wanted));
    insert into public.task_labels (task_id, label_id)
    select set_labels.task_id, l from unnest(wanted) l on conflict do nothing;
    -- A task an automation has keeps the Automation label.
    perform private.keep_automation_label(set_labels.task_id);
  end if;
end;
$$;

drop function private.keep_design_label(uuid);
drop function private.designer_label(uuid);
