-- Projects: shared lists of tasks with an owner, a due date and a description, which can also hold orders and calls.
-- They replace each person's private task groups (each group becomes a project its person owns, with its tasks).
--
-- Who sees what:
-- - Admins see and change every project.
-- - Marketing users manage the projects they own or created, and those where they're a Delegate Admin: its details,
--   all its tasks, its notes, its history and its calls. They never see its orders (Marketing can't see orders).
-- - Anyone with a task in a project (Marketing, Designer, Factory) sees its details and their own tasks only.
-- - A project's orders show only to admins, and to the factory whose order it is.
-- - Only admins delete a project or change its owner. Admins and the owner choose its Delegate Admins.
-- Each order, call and task is in at most one project. Deleting a project keeps its tasks, orders and calls.
--
-- Also gathers the notes access rules into one check, written once and used to read, add and delete notes.
--
-- To undo it: supabase/rollbacks/20261211130000_projects_rollback.sql.

-- A person's name as the app shows it: first and last name, or their email.
create function private.profile_name(person uuid)
 returns text
 language sql
 stable security definer
 set search_path to ''
as $$
  select coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email)
  from public.profiles p where p.id = person;
$$;

-- 1. Projects and their Delegate Admins.

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint projects_name_check check (char_length(btrim(name)) between 1 and 120),
  description text constraint projects_description_check check (char_length(description) <= 50000),
  due_date date,
  status text not null default 'active' constraint projects_status_check check (status in ('active', 'done', 'archived')),
  -- An admin or Marketing user. Empty only if their account is deleted, until an admin picks another owner.
  owner_id uuid references public.profiles (id) on delete set null,
  -- Kept on the project, so people with only a task in it (who can't read others' profiles) see who owns it.
  owner_name text,
  created_by uuid references public.profiles (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index projects_name_key on public.projects (lower(btrim(name)));
create index projects_owner_id_idx on public.projects (owner_id);
create index projects_created_by_idx on public.projects (created_by);

-- Marketing users who manage a project with its owner.
create table public.project_delegates (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  user_name text,
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create index project_delegates_user_id_idx on public.project_delegates (user_id);

-- Tasks, orders and calls each belong to one project at most.
alter table public.tasks
  add column project_id uuid references public.projects (id) on delete set null,
  -- Kept on the task, so people who can't read others' profiles (Marketing managing a project) see who has it.
  add column assignee_name text;
alter table public.orders add column project_id uuid references public.projects (id) on delete set null;
alter table public.calls add column project_id uuid references public.projects (id) on delete set null;

create index tasks_project_id_idx on public.tasks (project_id);
create index orders_project_id_idx on public.orders (project_id);
create index calls_project_id_idx on public.calls (project_id);

-- The projects the signed-in Marketing user manages: they own or created it, or are one of its Delegate Admins.
create function private.my_managed_projects()
 returns setof uuid
 language sql
 stable security definer
 set search_path to ''
as $$
  select p.id from public.projects p
  where (select private.is_marketing())
    and (p.owner_id = (select auth.uid()) or p.created_by = (select auth.uid())
         or exists (select 1 from public.project_delegates d where d.project_id = p.id and d.user_id = (select auth.uid())));
$$;

-- The projects where the signed-in user (with an active account) has a task.
create function private.my_task_projects()
 returns setof uuid
 language sql
 stable security definer
 set search_path to ''
as $$
  select distinct t.project_id from public.tasks t
  where t.assignee_id = (select auth.uid()) and t.project_id is not null and (select private.my_role()) is not null;
$$;

-- Whether the signed-in user manages this project: an admin, or a Marketing user who manages it.
create function private.manages_project(target uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $$
  select coalesce((select private.is_admin()), false) or target in (select private.my_managed_projects());
$$;

-- Stamps who made a project and the owner's name; the owner must be an active admin or Marketing user. Only admins
-- change a project's owner.
create function private.check_project()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $$
declare
  owner public.profiles;
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_by_name := private.profile_name(new.created_by);
    new.created_at := now();
    if new.owner_id is null then
      raise exception 'A project needs an owner.' using errcode = '23502';
    end if;
  elsif auth.uid() is not null and not private.is_admin()
        and (new.owner_id, new.created_by, new.created_by_name, new.created_at)
            is distinct from (old.owner_id, old.created_by, old.created_by_name, old.created_at) then
    raise exception 'Only admins can change a project''s owner.' using errcode = '42501';
  end if;

  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    select * into owner from public.profiles p where p.id = new.owner_id;
    if owner.id is null or owner.role not in ('admin', 'marketing') or owner.disabled_at is not null then
      raise exception 'A project''s owner must be an admin or Marketing user whose account is active.' using errcode = '23514';
    end if;
  end if;
  new.owner_name := case when new.owner_id is null then null
                         when tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then old.owner_name
                         else private.profile_name(new.owner_id) end;
  new.updated_at := now();
  return new;
end;
$$;

create trigger projects_check before insert or update on public.projects
  for each row execute function private.check_project();

-- A Delegate Admin must be an active Marketing user (the owner and admins manage the project anyway).
create function private.check_project_delegate()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = new.user_id and p.role = 'marketing' and p.disabled_at is null) then
    raise exception 'A Delegate Admin must be a Marketing user whose account is active.' using errcode = '23514';
  end if;
  new.user_name := private.profile_name(new.user_id);
  new.added_at := now();
  return new;
end;
$$;

create trigger project_delegates_check before insert on public.project_delegates
  for each row execute function private.check_project_delegate();

alter table public.projects enable row level security;
alter table public.project_delegates enable row level security;

create policy "Admins have full access to projects" on public.projects
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- The owner and creator columns are checked on the row itself, so a Marketing user sees a project they just added.
create policy "People read the projects they're part of" on public.projects
  for select to authenticated
  using (
    ((select private.is_marketing()) and (owner_id = (select auth.uid()) or created_by = (select auth.uid())))
    or id in (select private.my_managed_projects())
    or id in (select private.my_task_projects())
  );

create policy "Marketing users add projects" on public.projects
  for insert to authenticated
  with check ((select private.is_marketing()) and created_by = (select auth.uid()));

create policy "Marketing users change the projects they manage" on public.projects
  for update to authenticated
  using (id in (select private.my_managed_projects()))
  with check (id in (select private.my_managed_projects()));

create policy "Admins have full access to Delegate Admins" on public.project_delegates
  for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "Project managers see its Delegate Admins" on public.project_delegates
  for select to authenticated
  using (project_id in (select private.my_managed_projects()));

create policy "Project owners add Delegate Admins" on public.project_delegates
  for insert to authenticated
  with check ((select private.is_marketing())
              and project_id in (select p.id from public.projects p where p.owner_id = (select auth.uid())));

create policy "Project owners remove Delegate Admins" on public.project_delegates
  for delete to authenticated
  using ((select private.is_marketing())
         and project_id in (select p.id from public.projects p where p.owner_id = (select auth.uid())));

-- The people a project's tasks can be given to, and its owners and Delegate Admins can be chosen from: active admin,
-- Marketing, Designer and factory users. Only admins and Marketing users get the list (others can't read profiles).
create function public.project_people()
 returns table (id uuid, first_name text, last_name text, email text, role text, factory_id uuid, factory_name text)
 language sql
 stable security definer
 set search_path to ''
as $$
  select p.id, p.first_name, p.last_name, p.email, p.role, p.factory_id, f.name
  from public.profiles p
  left join public.factories f on f.id = p.factory_id
  where coalesce((select private.my_role()) in ('admin', 'marketing'), false)
    and p.role in ('admin', 'marketing', 'designer', 'factory') and p.disabled_at is null
  order by lower(coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email));
$$;

revoke execute on function public.project_people() from public, anon;
grant execute on function public.project_people() to authenticated;

-- 2. Tasks, orders and calls in a project.

update public.tasks t set assignee_name = private.profile_name(t.assignee_id) where t.assignee_id is not null;

-- Marketing users manage every task in the projects they manage (anyone else only changes their own tasks' status).
create policy "Project managers manage their projects' tasks" on public.tasks
  for all to authenticated
  using (project_id in (select private.my_managed_projects()))
  with check (project_id in (select private.my_managed_projects()));

-- As before, plus: the assignee's name is kept on the task, and the Marketing users managing a project change its
-- tasks freely.
create or replace function private.check_task()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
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
       and not (old.project_id is not null and old.project_id in (select private.my_managed_projects()))
       and (new.title, new.description, new.due_date, new.assignee_id, new.order_id, new.project_id, new.created_by, new.created_by_name, new.created_at)
           is distinct from
           (old.title, old.description, old.due_date, old.assignee_id, old.order_id, old.project_id, old.created_by, old.created_by_name, old.created_at) then
      raise exception 'You can only change the status of your tasks.' using errcode = '42501';
    end if;
  end if;

  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    select * into assignee from public.profiles p where p.id = new.assignee_id;
    if assignee.id is null or assignee.role not in ('admin', 'factory', 'marketing', 'designer') or assignee.disabled_at is not null then
      raise exception 'A task can only be assigned to an admin, factory, Marketing or Designer user whose account is active.';
    end if;
  end if;
  new.assignee_name := case when new.assignee_id is null then null
                            when tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id then old.assignee_name
                            else private.profile_name(new.assignee_id) end;

  new.completed_at := case when new.status <> 'done' then null
                           when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at
                           else now() end;
  new.updated_at := now();
  return new;
end;
$function$;

-- Only admins, and the Marketing users managing the projects involved, put a call in a project or take it out.
create function private.check_call_project()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $$
begin
  if auth.uid() is not null and not private.is_admin()
     and ((tg_op = 'UPDATE' and old.project_id is not null and old.project_id is distinct from new.project_id
           and not private.manages_project(old.project_id))
          or (new.project_id is not null and (tg_op = 'INSERT' or new.project_id is distinct from old.project_id)
              and not private.manages_project(new.project_id))) then
    raise exception 'You can only put a call in a project you manage, or take it out of one.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger calls_check_project before insert or update of project_id on public.calls
  for each row execute function private.check_call_project();

-- 3. History: projects get one, like tasks; a task or call joining or leaving a project shows in the project's
-- history, and an order's or task's history shows when it moves to another project.

alter table public.record_events add column project_id uuid references public.projects (id) on delete cascade;
alter table public.record_events drop constraint record_events_one_record;
alter table public.record_events
  add constraint record_events_one_record check (num_nonnulls(lead_id, task_id, bug_report_id, project_id) = 1);
create index record_events_project_id_idx on public.record_events (project_id, changed_at desc);

-- A project's history only shows to the people who manage it, not to those who only have a task in it.
drop policy "People who can see the record see its history" on public.record_events;
create policy "People who can see the record see its history" on public.record_events
  for select to authenticated
  using (
    ((lead_id is not null) and exists (select 1 from public.leads l where l.id = record_events.lead_id))
    or ((task_id is not null) and exists (select 1 from public.tasks t where t.id = record_events.task_id))
    or ((bug_report_id is not null) and exists (select 1 from public.bug_reports b where b.id = record_events.bug_report_id))
    or ((project_id is not null) and ((select private.is_admin()) or project_id in (select private.my_managed_projects())))
  );

create or replace function private.log_record_event()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  fields text[];
  long_fields text[];
  old_row jsonb;
  new_row jsonb := to_jsonb(new);
  changes jsonb := '{}'::jsonb;
  f text;
begin
  if tg_table_name = 'tasks' then
    fields := array['title', 'description', 'status', 'due_date', 'assignee_id', 'order_id', 'project_id'];
    long_fields := array['description'];
  elsif tg_table_name = 'leads' then
    fields := array['first_name', 'last_name', 'organization_name', 'email', 'phone', 'state', 'country', 'source', 'status'];
    long_fields := array[]::text[];
  elsif tg_table_name = 'projects' then
    fields := array['name', 'description', 'status', 'due_date', 'owner_id'];
    long_fields := array['description'];
  else
    fields := array['title', 'description', 'expected', 'status', 'resolution', 'fixed_in'];
    long_fields := array['description', 'expected'];
  end if;

  if tg_op = 'INSERT' then
    changes := jsonb_build_object('status', jsonb_build_object('to', new_row -> 'status'));
  else
    old_row := to_jsonb(old);
    foreach f in array fields loop
      continue when (old_row -> f) is not distinct from (new_row -> f);
      if f = any (long_fields) then
        changes := changes || jsonb_build_object(f, '{}'::jsonb);
      elsif f in ('assignee_id', 'owner_id') then
        changes := changes || jsonb_build_object(replace(f, '_id', ''), jsonb_build_object(
          'from', private.profile_name((old_row ->> f)::uuid),
          'to', private.profile_name((new_row ->> f)::uuid)));
      elsif f = 'order_id' then
        changes := changes || jsonb_build_object('order', jsonb_build_object(
          'from', (select o.margen_order_id from public.orders o where o.id = (old_row ->> f)::uuid),
          'to', (select o.margen_order_id from public.orders o where o.id = (new_row ->> f)::uuid)));
      elsif f = 'project_id' then
        changes := changes || jsonb_build_object('project', jsonb_build_object(
          'from', (select p.name from public.projects p where p.id = (old_row ->> f)::uuid),
          'to', (select p.name from public.projects p where p.id = (new_row ->> f)::uuid)));
      else
        changes := changes || jsonb_build_object(f, jsonb_build_object('from', old_row -> f, 'to', new_row -> f));
      end if;
    end loop;
    if changes = '{}'::jsonb then
      return null;
    end if;
  end if;

  insert into public.record_events (lead_id, task_id, bug_report_id, project_id, action, changes, changed_by)
  values (
    case when tg_table_name = 'leads' then new.id end,
    case when tg_table_name = 'tasks' then new.id end,
    case when tg_table_name = 'bug_reports' then new.id end,
    case when tg_table_name = 'projects' then new.id end,
    case when tg_op = 'INSERT' then 'created' else 'updated' end,
    changes,
    -- Null when the change came from outside the app (the website's lead form, the SQL editor).
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$function$;

create trigger projects_history after insert or update on public.projects
  for each row execute function private.log_record_event();

-- A task, call or Delegate Admin joining or leaving a project, in the project's history. Nothing is written for a
-- project being deleted.
create function private.log_project_link()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $$
declare
  field text := case tg_table_name when 'tasks' then 'task' when 'calls' then 'call' else 'delegate' end;
  old_project uuid := case when tg_op in ('UPDATE', 'DELETE') then old.project_id end;
  new_project uuid := case when tg_op in ('INSERT', 'UPDATE') then new.project_id end;
  old_label text;
  new_label text;
  me uuid := (select id from public.profiles where id = (select auth.uid()));
begin
  if old_project is not distinct from new_project then
    return null;
  end if;
  if tg_table_name = 'project_delegates' then
    old_label := case when tg_op = 'DELETE' then old.user_name end;
    new_label := case when tg_op = 'INSERT' then new.user_name end;
  else
    old_label := case when tg_op in ('UPDATE', 'DELETE') then old.title end;
    new_label := case when tg_op in ('INSERT', 'UPDATE') then new.title end;
  end if;
  if old_project is not null then
    insert into public.record_events (project_id, action, changes, changed_by)
    select old_project, 'updated', jsonb_build_object(field, jsonb_build_object('from', old_label, 'to', null)), me
    where exists (select 1 from public.projects p where p.id = old_project);
  end if;
  if new_project is not null then
    insert into public.record_events (project_id, action, changes, changed_by)
    select new_project, 'updated', jsonb_build_object(field, jsonb_build_object('from', null, 'to', new_label)), me
    where exists (select 1 from public.projects p where p.id = new_project);
  end if;
  return null;
end;
$$;

create trigger tasks_project_history after insert or delete or update of project_id on public.tasks
  for each row execute function private.log_project_link();
create trigger calls_project_history after insert or delete or update of project_id on public.calls
  for each row execute function private.log_project_link();
create trigger project_delegates_history after insert or delete on public.project_delegates
  for each row execute function private.log_project_link();

-- An order's history (admins only) says when it joins, leaves or changes project.
create or replace function private.log_order_event()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  old_row jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  new_row jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  changes jsonb := '{}'::jsonb;
  field text;
  old_name text;
  new_name text;
begin
  foreach field in array array[
    'margen_order_id', 'factory_order_id', 'order_status', 'production_status',
    'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number', 'archived_at', 'hi_vis', 'heavyweight',
    'delivery_name', 'delivery_phone', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city',
    'delivery_state', 'delivery_postal_code', 'delivery_country', 'delivery_note',
    'needed_by', 'race_date', 'race_name'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  if coalesce(old_row -> 'organization_id', 'null') is distinct from coalesce(new_row -> 'organization_id', 'null') then
    select name into old_name from public.organizations where id = (old_row ->> 'organization_id')::uuid;
    select name into new_name from public.organizations where id = (new_row ->> 'organization_id')::uuid;
    changes := changes || jsonb_build_object('organization', jsonb_build_object('from', old_name, 'to', new_name));
  end if;

  if coalesce(old_row -> 'factory_id', 'null') is distinct from coalesce(new_row -> 'factory_id', 'null') then
    old_name := null;
    new_name := null;
    select name into old_name from public.factories where id = (old_row ->> 'factory_id')::uuid;
    select name into new_name from public.factories where id = (new_row ->> 'factory_id')::uuid;
    changes := changes || jsonb_build_object('factory', jsonb_build_object('from', old_name, 'to', new_name));
  end if;

  if coalesce(old_row -> 'project_id', 'null') is distinct from coalesce(new_row -> 'project_id', 'null') then
    old_name := null;
    new_name := null;
    select name into old_name from public.projects where id = (old_row ->> 'project_id')::uuid;
    select name into new_name from public.projects where id = (new_row ->> 'project_id')::uuid;
    changes := changes || jsonb_build_object('project', jsonb_build_object('from', old_name, 'to', new_name));
  end if;

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  values (
    coalesce(new.id, old.id),
    coalesce(new.margen_order_id, old.margen_order_id),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    (select id from public.profiles where id = auth.uid())
  );
  return null;
end;
$function$;

-- 4. Notes: projects get notes, and every notes rule is now one check, written once below.
-- Admins keep their own rule (they read, add and delete every note). Anyone else reads, adds and deletes their own
-- notes where the check says they may:
-- - on an order of their factory (factory users);
-- - on a task they can see (their own tasks, or a project's tasks for the Marketing users managing it);
-- - on a project they manage (Marketing);
-- - on an athlete (Marketing), unless it's for admins only;
-- - on a bug report they sent, unless it's for admins only.

alter table public.notes add column project_id uuid references public.projects (id) on delete cascade;
alter table public.notes drop constraint notes_one_subject;
alter table public.notes add constraint notes_one_subject
  check (num_nonnulls(contact_id, athlete_id, factory_id, organization_id, order_id, lead_id, task_id, bug_report_id, project_id) = 1);
create index notes_project_id_idx on public.notes (project_id, created_at desc);

drop policy "Factory users delete their own order notes" on public.notes;
drop policy "Factory users delete their own task notes" on public.notes;
drop policy "Marketing and Designer users delete their own task notes" on public.notes;
drop policy "Marketing users delete their own athlete notes" on public.notes;
drop policy "Users delete their own notes on their bug reports" on public.notes;
drop policy "Factory users add notes to their orders" on public.notes;
drop policy "Factory users add notes to their tasks" on public.notes;
drop policy "Marketing and Designer users add notes to their tasks" on public.notes;
drop policy "Marketing users add athlete notes" on public.notes;
drop policy "Users add notes to their bug reports" on public.notes;
drop policy "Factory users read their orders' notes" on public.notes;
drop policy "Factory users read their tasks' notes" on public.notes;
drop policy "Marketing and Designer users read their tasks' notes" on public.notes;
drop policy "Marketing users read athlete notes" on public.notes;
drop policy "Users read the notes on their bug reports" on public.notes;

do $$
declare
  -- The one check. The tasks subquery goes through the tasks' own rules, so it's the tasks this person can see.
  open_to_me text := $check$
    (order_id is not null and order_id in (select o.id from public.orders o where o.factory_id = (select private.my_factory())))
    or (task_id is not null and task_id in (select t.id from public.tasks t))
    or (project_id is not null and project_id in (select private.my_managed_projects()))
    or (athlete_id is not null and not admins_only and (select private.is_marketing()))
    or (bug_report_id is not null and not admins_only and (select private.is_active_user())
        and bug_report_id in (select b.id from public.bug_reports b where b.reported_by = (select auth.uid())))
  $check$;
begin
  execute format('create policy "People read the notes where they may" on public.notes for select to authenticated using (%s)', open_to_me);
  execute format('create policy "People add notes where they may" on public.notes for insert to authenticated with check (created_by = (select auth.uid()) and (%s))', open_to_me);
  execute format('create policy "People delete their own notes where they may" on public.notes for delete to authenticated using (created_by = (select auth.uid()) and (%s))', open_to_me);
end;
$$;

-- 5. Emails: made owner or Delegate Admin, project due soon (3 days before), and a new note on a project, to its
-- owner and Delegate Admins. A task given in a project says which project in its email.

alter table public.email_outbox add column project_id uuid references public.projects (id) on delete cascade;
create index email_outbox_project_id_idx on public.email_outbox (project_id);
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind = any (array[
  'order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory',
  'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added', 'meeting_proposed', 'meeting_accepted',
  'meeting_declined', 'meeting_cancelled', 'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed',
  'job_sheet_added', 'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added']));
drop index public.email_outbox_one_waiting;
create unique index email_outbox_one_waiting on public.email_outbox
  (kind, coalesce(order_id, order_request_id, lead_id, note_id, task_id, meeting_id, bug_report_id, project_id), recipient_email)
  where status in ('pending', 'sending');

create or replace function private.email_kinds()
 returns text[]
 language sql
 immutable
 set search_path to ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
               'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added'];
$$;

-- One project email to each of these people with an active account, except whoever made the change.
create function private.queue_project_email(kind text, project uuid, people uuid[], note uuid default null)
 returns void
 language sql
 security definer
 set search_path to ''
as $$
  insert into public.email_outbox (kind, project_id, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select queue_project_email.kind, queue_project_email.project, queue_project_email.note, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.profiles p
  where p.id = any (queue_project_email.people)
    and p.disabled_at is null
    and p.id is distinct from auth.uid()
  on conflict do nothing;
$$;

-- The people who manage a project and get its emails: its owner and Delegate Admins.
create function private.project_managers(project uuid)
 returns uuid[]
 language sql
 stable security definer
 set search_path to ''
as $$
  select array_remove(array[(select p.owner_id from public.projects p where p.id = project)]
                      || coalesce((select array_agg(d.user_id) from public.project_delegates d where d.project_id = project), '{}'), null);
$$;

-- Made owner, from the app (a change from the SQL editor, like turning task groups into projects, sends nothing).
create function private.queue_project_owner_email()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $$
begin
  if auth.uid() is not null and new.owner_id is not null
     and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    perform private.queue_project_email('project_owner', new.id, array[new.owner_id]);
  end if;
  return null;
end;
$$;

create trigger projects_queue_owner_email after insert or update of owner_id on public.projects
  for each row execute function private.queue_project_owner_email();

create function private.queue_project_delegate_email()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $$
begin
  if auth.uid() is not null then
    perform private.queue_project_email('project_delegate', new.project_id, array[new.user_id]);
  end if;
  return null;
end;
$$;

create trigger project_delegates_queue_email after insert on public.project_delegates
  for each row execute function private.queue_project_delegate_email();

create function private.queue_project_note_email()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $$
begin
  if new.project_id is not null then
    perform private.queue_project_email('project_note_added', new.project_id, private.project_managers(new.project_id), new.id);
  end if;
  return null;
end;
$$;

create trigger notes_queue_project_email after insert on public.notes
  for each row execute function private.queue_project_note_email();

-- Every morning: active projects due in 3 days, to their owner and Delegate Admins.
create function private.queue_project_due_soon_emails()
 returns void
 language sql
 security definer
 set search_path to ''
as $$
  select private.queue_project_email('project_due_soon', p.id, private.project_managers(p.id))
  from public.projects p
  where p.status = 'active' and p.due_date = current_date + 3;
$$;

select cron.schedule('project-due-soon-emails', '0 16 * * *', 'select private.queue_project_due_soon_emails()');

-- What a project email says: the project, the note if it's about one, and the tasks still open.
create function private.project_email_details(project uuid, recipient_id uuid, note uuid default null)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $$
  select jsonb_build_object(
    'project_id', p.id,
    'project_name', p.name,
    'project_status', p.status,
    'due_date', p.due_date,
    'owner_name', p.owner_name,
    'description', p.description,
    'body', n.body,
    'written_by', n.author_name,
    'open_tasks', (select string_agg(t.title || coalesce(' (' || t.assignee_name || ')', '') || coalesce(', due ' || to_char(t.due_date, 'Mon FMDD'), ''),
                                     E'\n' order by t.due_date nulls last, t.title)
                   from public.tasks t where t.project_id = p.id and t.status <> 'done'),
    'first_name', (select r.first_name from public.profiles r where r.id = project_email_details.recipient_id))
  from public.projects p
  left join public.notes n on n.id = project_email_details.note
  where p.id = project_email_details.project;
$$;

-- A task's email also names its project.
create or replace function private.task_email_details(task_id uuid, recipient_id uuid, note_id uuid default null::uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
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
$function$;

-- The done and note emails also go to a Marketing user who gave the task (in a project they manage).
create or replace function private.queue_task_creator_email(kind text, task_id uuid, note_id uuid)
 returns void
 language sql
 security definer
 set search_path to ''
as $function$
  insert into public.email_outbox (kind, task_id, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select queue_task_creator_email.kind, t.id, queue_task_creator_email.note_id, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.tasks t
  join public.profiles p on p.id = t.created_by
  where t.id = queue_task_creator_email.task_id
    and p.role in ('admin', 'marketing') and p.disabled_at is null
    and p.id is distinct from auth.uid()
  on conflict do nothing;
$function$;

create or replace function public.claim_due_emails(secret text, batch integer default 20)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  settings public.email_settings;
  emails jsonb;
begin
  if secret is null or secret is distinct from
     (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'email_sender_secret') then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  update public.email_outbox o set status = 'pending'
  where o.status = 'sending' and o.claimed_at < now() - interval '10 minutes';

  select * into settings from public.email_settings;
  if settings.mode = 'off' or settings.paused then
    return jsonb_build_object('settings', to_jsonb(settings), 'emails', '[]'::jsonb);
  end if;

  with due as (
    select o.id from public.email_outbox o
    where o.status = 'pending' and o.send_after <= now()
    order by o.send_after
    limit least(greatest(batch, 1), 50)
    for update skip locked
  ), claimed as (
    update public.email_outbox o
    set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
    from due where o.id = due.id
    returning o.*
  )
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('details',
           case when c.sample then private.sample_email_details(c.kind, c.recipient_id)
                when c.lead_id is not null then private.lead_email_details(c.lead_id, c.recipient_id)
                when c.task_id is not null then private.task_email_details(c.task_id, c.recipient_id, c.note_id)
                when c.project_id is not null then private.project_email_details(c.project_id, c.recipient_id, c.note_id)
                when c.meeting_id is not null then private.meeting_email_details(c.meeting_id, c.recipient_id)
                when c.bug_report_id is not null then private.bug_email_details(c.bug_report_id, c.note_id, c.recipient_id)
                when c.kind in ('order_note_from_factory', 'order_note_from_admin')
                  then private.order_note_email_details(c.note_id, c.recipient_id, c.contact_id)
                when c.kind = 'job_sheet_added' then private.job_sheet_email_details(c.order_id, c.recipient_id)
                when c.note_id is not null then private.note_email_details(c.note_id, c.recipient_id)
                else private.email_details(c.order_id, c.order_request_id, c.recipient_id, c.contact_id) end)), '[]'::jsonb)
  into emails from claimed c;

  return jsonb_build_object('settings', to_jsonb(settings), 'emails', emails);
end;
$function$;

-- 6. Task groups become projects: each admin's or Marketing user's group becomes a project they own, with the tasks
-- they put in it (a name another project has gets the person's name after it). Groups of others are dropped.

do $$
declare
  g record;
  project uuid;
  project_name text;
begin
  for g in
    select tg.id, btrim(tg.name) as name, tg.user_id, tg.created_at, private.profile_name(tg.user_id) as person
    from public.task_groups tg
    join public.profiles p on p.id = tg.user_id
    where p.role in ('admin', 'marketing') and p.disabled_at is null
    order by tg.created_at
  loop
    project_name := g.name;
    if exists (select 1 from public.projects x where lower(btrim(x.name)) = lower(project_name)) then
      project_name := left(g.name, 100) || ' (' || coalesce(g.person, 'group') || ')';
    end if;
    insert into public.projects (name, owner_id, created_by)
    values (project_name, g.user_id, g.user_id)
    returning id into project;
    update public.tasks t set project_id = project
    from public.task_group_tasks x
    where x.group_id = g.id and x.task_id = t.id and t.project_id is null;
  end loop;
end;
$$;

drop table public.task_group_tasks;
drop table public.task_groups;
