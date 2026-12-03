-- Task groups: each admin and factory user sorts the tasks they can see into groups of their own, e.g. "Factory"
-- or "Products". Groups are private: nobody else sees them, or which group someone put a task in. A task is in at
-- most one of each person's groups; deleting a group leaves its tasks, just not grouped.
--
-- To undo all of it: supabase/rollbacks/20261203120000_task_groups_rollback.sql.

create table public.task_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (btrim(name) <> '' and length(name) <= 60),
  created_at timestamptz not null default now(),
  -- So a task's group is always one of the same person's groups (task_group_tasks' foreign key).
  unique (id, user_id)
);

create unique index task_groups_user_name_idx on public.task_groups (user_id, lower(btrim(name)));

alter table public.task_groups enable row level security;

-- my_role() is null for a disabled account.
create policy "Task users manage their own groups" on public.task_groups
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory'))
  with check (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory'));

-- Which of their groups each person put a task in.
create table public.task_group_tasks (
  user_id uuid not null default auth.uid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  group_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, task_id),
  foreign key (group_id, user_id) references public.task_groups (id, user_id) on delete cascade
);

create index task_group_tasks_group_id_idx on public.task_group_tasks (group_id, user_id);
create index task_group_tasks_task_id_idx on public.task_group_tasks (task_id);

alter table public.task_group_tasks enable row level security;

create policy "Task users read their own grouping" on public.task_group_tasks
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Only tasks they can see (the tasks table's own rules apply in the subquery).
create policy "Task users group the tasks they see" on public.task_group_tasks
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory')
              and task_id in (select t.id from public.tasks t));

create policy "Task users move the tasks they grouped" on public.task_group_tasks
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.my_role()) in ('admin', 'factory'))
  with check (user_id = (select auth.uid()) and task_id in (select t.id from public.tasks t));

create policy "Task users ungroup tasks" on public.task_group_tasks
  for delete to authenticated
  using (user_id = (select auth.uid()));
