-- Labels on projects and tasks: one shared list of coloured labels (e.g. "Shoot" in blue), which every signed-in user
-- sees. A project or task can have several. Whoever can edit a project or task puts labels on it: admins, and the
-- Marketing users managing the project (its owner, creator or Delegate Admins) for the project and its tasks. Admins
-- and Marketing users create new labels; only admins rename, recolour or delete them.
--
-- To undo it: supabase/rollbacks/20261214170000_labels_rollback.sql.

create table public.labels (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 40),
  -- One of the app's label colours (src/features/labels/labels.ts), each readable in light and dark mode.
  color text not null default 'gray'
    check (color in ('gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
-- "Shoot" and " shoot " are the same label.
create unique index labels_name_key on public.labels (lower(btrim(name)));

create table public.project_labels (
  project_id uuid not null references public.projects (id) on delete cascade,
  label_id uuid not null references public.labels (id) on delete cascade,
  primary key (project_id, label_id)
);
create index project_labels_label_id_idx on public.project_labels (label_id);

create table public.task_labels (
  task_id uuid not null references public.tasks (id) on delete cascade,
  label_id uuid not null references public.labels (id) on delete cascade,
  primary key (task_id, label_id)
);
create index task_labels_label_id_idx on public.task_labels (label_id);

alter table public.labels enable row level security;
alter table public.project_labels enable row level security;
alter table public.task_labels enable row level security;
revoke all on public.labels, public.project_labels, public.task_labels from anon;

-- Labels are public to everyone signed in.
create policy "Signed-in users read labels" on public.labels
  for select to authenticated using (true);
create policy "Admins and Marketing users add labels" on public.labels
  for insert to authenticated
  with check (((select private.is_admin()) or (select private.is_marketing())) and created_by = (select auth.uid()));
create policy "Admins change labels" on public.labels
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins delete labels" on public.labels
  for delete to authenticated using ((select private.is_admin()));

-- A project's labels show to whoever sees the project (the projects rules decide).
create policy "People read the labels of projects they see" on public.project_labels
  for select to authenticated using (project_id in (select p.id from public.projects p));
create policy "Project managers label their projects" on public.project_labels
  for insert to authenticated
  with check ((select private.is_admin()) or project_id in (select private.my_managed_projects()));
create policy "Project managers unlabel their projects" on public.project_labels
  for delete to authenticated
  using ((select private.is_admin()) or project_id in (select private.my_managed_projects()));

-- A task's labels show to whoever sees the task (the tasks rules decide).
create policy "People read the labels of tasks they see" on public.task_labels
  for select to authenticated using (task_id in (select t.id from public.tasks t));
create policy "Task managers label tasks" on public.task_labels
  for insert to authenticated
  with check ((select private.is_admin())
              or task_id in (select t.id from public.tasks t where t.project_id in (select private.my_managed_projects())));
create policy "Task managers unlabel tasks" on public.task_labels
  for delete to authenticated
  using ((select private.is_admin())
         or task_id in (select t.id from public.tasks t where t.project_id in (select private.my_managed_projects())));

-- Sets a project's or a task's labels to exactly these, in one go. Run as the user, so the rules above decide.
create function public.set_labels(project_id uuid, task_id uuid, label_ids uuid[])
returns void
language plpgsql
security invoker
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
  end if;
end;
$$;

revoke all on function public.set_labels(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.set_labels(uuid, uuid, uuid[]) to authenticated;
