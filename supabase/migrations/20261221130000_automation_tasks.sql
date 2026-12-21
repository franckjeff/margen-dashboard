-- Tasks given to an automation account (Admin Automation or Marketing Automation) carry the Automation label, so the
-- Tasks lists can show automation tasks apart from manual ones. The label is added when such an account is given the
-- task, kept while it has it, and taken off when the task goes to a person instead.

-- The label, found by its name as everywhere else (names are unique in any case). Made if missing, e.g. if an admin
-- deleted it.
create function private.automation_label() returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  found uuid;
begin
  select l.id into found from public.labels l where lower(btrim(l.name)) = 'automation';
  if found is null then
    insert into public.labels (name, color) values ('Automation', 'purple')
    on conflict ((lower(btrim(name)))) do nothing
    returning id into found;
    if found is null then
      select l.id into found from public.labels l where lower(btrim(l.name)) = 'automation';
    end if;
  end if;
  return found;
end;
$$;
revoke execute on function private.automation_label() from public, anon, authenticated;

-- Whether an account is an Admin Automation or Marketing Automation one.
create function private.is_automation(who uuid) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.automation from public.profiles p where p.id = who), false);
$$;
revoke execute on function private.is_automation(uuid) from public, anon, authenticated;

-- Puts the label on, or takes it off, as the task's assignee changes.
create function private.tag_automation_task() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is not null and private.is_automation(new.assignee_id) then
    insert into public.task_labels (task_id, label_id) values (new.id, private.automation_label()) on conflict do nothing;
  elsif tg_op = 'UPDATE' and old.assignee_id is not null and private.is_automation(old.assignee_id) then
    delete from public.task_labels tl
    where tl.task_id = new.id and tl.label_id = (select l.id from public.labels l where lower(btrim(l.name)) = 'automation');
  end if;
  return null;
end;
$$;

create trigger tasks_tag_automation
  after insert or update of assignee_id on public.tasks
  for each row execute function private.tag_automation_task();

-- Keeps it on a task an automation has while its labels are set from the form.
create function private.keep_automation_label(task uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.tasks t where t.id = task and t.assignee_id is not null and private.is_automation(t.assignee_id)) then
    insert into public.task_labels (task_id, label_id) values (task, private.automation_label()) on conflict do nothing;
  end if;
end;
$$;
revoke execute on function private.keep_automation_label(uuid) from public, anon;
grant execute on function private.keep_automation_label(uuid) to authenticated;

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

-- The people tasks are given to, now saying which are automation accounts (so the task form can add the label).
drop function public.project_people();
create function public.project_people()
returns table (id uuid, first_name text, last_name text, email text, role text, factory_id uuid, factory_name text, automation boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.first_name, p.last_name, p.email, p.role, p.factory_id, f.name, p.automation
  from public.profiles p
  left join public.factories f on f.id = p.factory_id
  where p.disabled_at is null
    and ((coalesce((select private.my_role()) in ('admin', 'marketing'), false)
          and p.role in ('admin', 'marketing', 'designer', 'factory', 'athlete', 'dealer'))
         -- Designer and Dealer users give tasks to themselves, admins and Marketing users.
         or (coalesce((select private.my_role()) in ('designer', 'dealer'), false)
             and (p.role in ('admin', 'marketing') or p.id = (select auth.uid())))
         or ((select private.my_factory()) is not null
             and (p.role = 'admin' or (p.role = 'factory' and p.factory_id = (select private.my_factory())))))
  order by lower(coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email));
$$;
revoke execute on function public.project_people() from public, anon;
grant execute on function public.project_people() to authenticated;

-- The label itself, and on the tasks automation accounts already have.
select private.automation_label();
insert into public.task_labels (task_id, label_id)
select t.id, private.automation_label() from public.tasks t
where t.assignee_id is not null and private.is_automation(t.assignee_id)
on conflict do nothing;

-- The Automation label replaces the old "Can Automate" one: it's taken off the tasks and projects that have it (by
-- deleting it, which removes it from them) and deleted.
delete from public.labels where lower(btrim(name)) = 'can automate';
