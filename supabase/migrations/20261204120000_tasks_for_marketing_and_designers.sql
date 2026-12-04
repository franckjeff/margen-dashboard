-- Tasks can also be given to Marketing and Designer accounts.
--
-- Like a factory user, a Marketing or Designer user sees only the tasks given to them: they change the status, add
-- notes and delete their own notes, nothing else (private.check_task() refuses any other change from a non-admin).
-- They also sort their tasks into groups of their own. They get the "task assigned" email like everyone else.
-- my_role() is null for a disabled account, so a disabled user sees none of this.
--
-- To undo: supabase/rollbacks/20261204120000_tasks_for_marketing_and_designers_rollback.sql.

-- Who a task can be given to: an admin, factory, Marketing or Designer user whose account is active.
create or replace function private.check_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author public.profiles;
  assignee public.profiles;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    select * into author from public.profiles p where p.id = new.created_by;
    new.created_by_name := coalesce(nullif(btrim(coalesce(author.first_name, '') || ' ' || coalesce(author.last_name, '')), ''), author.email);
    new.created_at := now();
  else
    if auth.uid() is not null and not private.is_admin()
       and (new.title, new.description, new.due_date, new.assignee_id, new.order_id, new.created_by, new.created_by_name, new.created_at)
           is distinct from
           (old.title, old.description, old.due_date, old.assignee_id, old.order_id, old.created_by, old.created_by_name, old.created_at) then
      raise exception 'You can only change the status of your tasks.' using errcode = '42501';
    end if;
  end if;

  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    select * into assignee from public.profiles p where p.id = new.assignee_id;
    if assignee.id is null or assignee.role not in ('admin', 'factory', 'marketing', 'designer') or assignee.disabled_at is not null then
      raise exception 'A task can only be assigned to an admin, factory, Marketing or Designer user whose account is active.';
    end if;
  end if;

  new.completed_at := case when new.status <> 'done' then null
                           when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at
                           else now() end;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.check_task() from public, anon, authenticated;

create policy "Marketing and Designer users read their tasks" on public.tasks
  for select to authenticated
  using (assignee_id = (select auth.uid()) and (select private.my_role()) in ('marketing', 'designer'));

create policy "Marketing and Designer users update their tasks" on public.tasks
  for update to authenticated
  using (assignee_id = (select auth.uid()) and (select private.my_role()) in ('marketing', 'designer'))
  with check (assignee_id = (select auth.uid()));

-- Their tasks' notes. Marketing users' athlete notes have rules of their own.
create policy "Marketing and Designer users read their tasks' notes" on public.notes
  for select to authenticated
  using (task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid()))
         and (select private.my_role()) in ('marketing', 'designer'));

create policy "Marketing and Designer users add notes to their tasks" on public.notes
  for insert to authenticated
  with check (created_by = (select auth.uid())
              and task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid()))
              and (select private.my_role()) in ('marketing', 'designer'));

create policy "Marketing and Designer users delete their own task notes" on public.notes
  for delete to authenticated
  using (created_by = (select auth.uid())
         and task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid()))
         and (select private.my_role()) in ('marketing', 'designer'));

-- Their own task groups, as admins and factory users have.
drop policy "Task users manage their own groups" on public.task_groups;
create policy "Task users manage their own groups" on public.task_groups
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory', 'marketing', 'designer'))
  with check (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory', 'marketing', 'designer'));

drop policy "Task users group the tasks they see" on public.task_group_tasks;
create policy "Task users group the tasks they see" on public.task_group_tasks
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory', 'marketing', 'designer')
              and task_id in (select t.id from public.tasks t));

drop policy "Task users move the tasks they grouped" on public.task_group_tasks;
create policy "Task users move the tasks they grouped" on public.task_group_tasks
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory', 'marketing', 'designer'))
  with check (user_id = (select auth.uid()) and task_id in (select t.id from public.tasks t));
