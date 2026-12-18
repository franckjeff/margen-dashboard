-- Admins-only projects: an admin can mark a project Admins only. Then no other role (Marketing, Designer, Dealer,
-- Athlete, factory or club users) sees the project, its tasks, its notes or its history, and its tasks can only be
-- given to admins. Every project there is now stays shared as before (the flag starts off).
--
-- Only admins turn the flag on or off. While it's on, the project's owner is an admin, it has no Delegate Admins, it
-- isn't a factory's project, and every task in it is an admin's or nobody's: turning it on is refused until that's so.
-- Restrictive policies hide these projects from everyone but admins whatever the other rules allow.

alter table public.projects add column admins_only boolean not null default false;

-- The admins-only projects, and the tasks in them, read past the rules that hide them (used by the rules below).
create function private.admins_only_projects() returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.projects p where p.admins_only;
$$;
revoke all on function private.admins_only_projects() from public, anon;
grant execute on function private.admins_only_projects() to authenticated;

create function private.admins_only_tasks() returns setof uuid language sql stable security definer set search_path = '' as $$
  select t.id from public.tasks t join public.projects p on p.id = t.project_id where p.admins_only;
$$;
revoke all on function private.admins_only_tasks() from public, anon;
grant execute on function private.admins_only_tasks() to authenticated;

-- Projects: only admins see, add or change an admins-only one.
create policy "Only admins see admins-only projects" on public.projects as restrictive for all to authenticated
  using (not admins_only or (select private.is_admin()))
  with check (not admins_only or (select private.is_admin()));

-- Their tasks, and the notes, history and Delegate Admins on them or their tasks.
create policy "Only admins see tasks in admins-only projects" on public.tasks as restrictive for all to authenticated
  using ((select private.is_admin()) or project_id is null or project_id not in (select private.admins_only_projects()))
  with check ((select private.is_admin()) or project_id is null or project_id not in (select private.admins_only_projects()));

create policy "Only admins see notes in admins-only projects" on public.notes as restrictive for all to authenticated
  using ((select private.is_admin())
         or ((project_id is null or project_id not in (select private.admins_only_projects()))
             and (task_id is null or task_id not in (select private.admins_only_tasks()))))
  with check ((select private.is_admin())
              or ((project_id is null or project_id not in (select private.admins_only_projects()))
                  and (task_id is null or task_id not in (select private.admins_only_tasks()))));

create policy "Only admins see history in admins-only projects" on public.record_events as restrictive for select to authenticated
  using ((select private.is_admin())
         or ((project_id is null or project_id not in (select private.admins_only_projects()))
             and (task_id is null or task_id not in (select private.admins_only_tasks()))));

create policy "Only admins see Delegate Admins of admins-only projects" on public.project_delegates as restrictive for all to authenticated
  using ((select private.is_admin()) or project_id not in (select private.admins_only_projects()))
  with check ((select private.is_admin()) or project_id not in (select private.admins_only_projects()));

-- Nobody but admins manages, or has tasks in, an admins-only project.
create or replace function private.my_managed_projects()
 returns setof uuid language sql stable security definer set search_path to ''
as $function$
  select p.id from public.projects p
  where not p.admins_only
    and (((select private.is_marketing())
          and (p.owner_id = (select auth.uid()) or p.created_by = (select auth.uid())
               or exists (select 1 from public.project_delegates d where d.project_id = p.id and d.user_id = (select auth.uid()))))
         or (p.factory_id is not null and p.factory_id = (select private.my_factory())));
$function$;

create or replace function private.my_task_projects()
 returns setof uuid language sql stable security definer set search_path to ''
as $function$
  select distinct t.project_id from public.tasks t join public.projects p on p.id = t.project_id
  where t.assignee_id = (select auth.uid()) and not p.admins_only and (select private.my_role()) is not null;
$function$;

-- Only admins can be @ mentioned in notes on an admins-only project or its tasks.
create or replace function private.may_mention(person uuid, subject text, subject_id uuid, admins_only boolean default false)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = person and p.disabled_at is null and p.role in ('admin', 'marketing', 'designer')
      and (
        p.role = 'admin'
        or (not admins_only
            and not (subject = 'project_id' and subject_id in (select private.admins_only_projects()))
            and not (subject = 'task_id' and subject_id in (select private.admins_only_tasks()))
            and (
              (p.role = 'marketing' and subject in ('project_id', 'task_id', 'athlete_id'))
              or (p.role = 'designer' and subject = 'task_id'
                  and exists (select 1 from public.tasks t where t.id = subject_id and t.assignee_id = person))
              or (subject = 'bug_report_id'
                  and exists (select 1 from public.bug_reports b where b.id = subject_id and b.reported_by = person))
            ))
      )
  );
$function$;

-- Projects: only admins set the flag; an admins-only project is an admin's, with no Delegate Admins, no factory and no
-- task given to anyone but an admin.
create or replace function private.check_project()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  owner public.profiles;
  mine uuid := (select private.my_factory());
  others int;
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.created_by_name := private.profile_name(new.created_by);
    new.created_at := now();
    if mine is not null then
      new.factory_id := mine;
      new.owner_id := auth.uid();
    elsif auth.uid() is not null and not private.is_admin() then
      new.factory_id := null;
    end if;
    if new.owner_id is null then
      raise exception 'A project needs an owner.' using errcode = '23502';
    end if;
  elsif auth.uid() is not null and not private.is_admin()
        and (new.owner_id, new.created_by, new.created_by_name, new.created_at, new.factory_id)
            is distinct from (old.owner_id, old.created_by, old.created_by_name, old.created_at, old.factory_id) then
    raise exception 'Only admins can change a project''s owner.' using errcode = '42501';
  end if;

  if auth.uid() is not null and not private.is_admin()
     and new.admins_only is distinct from (case when tg_op = 'INSERT' then false else old.admins_only end) then
    raise exception 'Only admins can make a project Admins only.' using errcode = '42501';
  end if;

  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id or new.factory_id is distinct from old.factory_id) then
    select * into owner from public.profiles p where p.id = new.owner_id;
    if owner.id is null or owner.disabled_at is not null
       or not (owner.role in ('admin', 'marketing') or (owner.role = 'factory' and owner.factory_id = new.factory_id)) then
      raise exception 'A project''s owner must be an admin or Marketing user, or a user of its factory, whose account is active.' using errcode = '23514';
    end if;
  end if;

  if new.admins_only then
    if new.factory_id is not null then
      raise exception 'A factory''s project can''t be Admins only.' using errcode = '23514';
    end if;
    if not exists (select 1 from public.profiles p where p.id = new.owner_id and p.role = 'admin') then
      raise exception 'An Admins only project must be owned by an admin.' using errcode = '23514';
    end if;
    if tg_op = 'UPDATE' then
      if exists (select 1 from public.project_delegates d where d.project_id = new.id) then
        raise exception 'Remove the project''s Delegate Admins before making it Admins only.' using errcode = '23514';
      end if;
      select count(*) into others from public.tasks t join public.profiles p on p.id = t.assignee_id
      where t.project_id = new.id and p.role <> 'admin';
      if others > 0 then
        raise exception 'Give the project''s % to admins first: an Admins only project''s tasks are only for admins.',
          case when others = 1 then 'task that''s someone else''s' else others || ' tasks that are someone else''s' end
          using errcode = '23514';
      end if;
    end if;
  end if;

  new.owner_name := case when new.owner_id is null then null
                         when tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then old.owner_name
                         else private.profile_name(new.owner_id) end;
  new.updated_at := now();
  return new;
end;
$function$;

-- No Delegate Admins on an admins-only project.
create or replace function private.check_project_delegate()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if exists (select 1 from public.projects p where p.id = new.project_id and p.admins_only) then
    raise exception 'An Admins only project has no Delegate Admins.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.profiles p where p.id = new.user_id and p.role = 'marketing' and p.disabled_at is null) then
    raise exception 'A Delegate Admin must be a Marketing user whose account is active.' using errcode = '23514';
  end if;
  new.user_name := private.profile_name(new.user_id);
  new.added_at := now();
  return new;
end;
$function$;

-- Tasks in an admins-only project are only given to admins.
create or replace function private.check_task()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  author public.profiles;
  assignee public.profiles;
  project_factory uuid;
  project_admins_only boolean;
  mine uuid := (select private.my_factory());
  me_role text := (select private.my_role());
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    select * into author from public.profiles p where p.id = new.created_by;
    new.created_by_name := coalesce(nullif(btrim(coalesce(author.first_name, '') || ' ' || coalesce(author.last_name, '')), ''), author.email);
    new.created_at := now();
  else
    if auth.uid() is not null and not private.is_admin()
       and not (old.project_id is not null and old.project_id in (select private.my_managed_projects()))
       and not (old.created_by is not distinct from auth.uid() and me_role in ('marketing', 'designer', 'dealer'))
       and (new.title, new.description, new.due_date, new.assignee_id, new.order_id, new.project_id, new.created_by, new.created_by_name, new.created_at)
           is distinct from
           (old.title, old.description, old.due_date, old.assignee_id, old.order_id, old.project_id, old.created_by, old.created_by_name, old.created_at) then
      raise exception 'You can only change the status of your tasks.' using errcode = '42501';
    end if;
  end if;

  if mine is not null and new.order_id is not null and (tg_op = 'INSERT' or new.order_id is distinct from old.order_id)
     and not exists (select 1 from public.orders o where o.id = new.order_id and o.factory_id = mine) then
    raise exception 'A task can only be about one of your factory''s orders.' using errcode = '42501';
  end if;

  -- Tasks Designer and Dealer users create: not in a project or about an order. Marketing users' tasks outside the
  -- projects they manage: not about an order either.
  if auth.uid() is not null and me_role in ('designer', 'dealer')
     and (new.project_id is not null or new.order_id is not null) then
    raise exception 'Your tasks can''t be in a project or about an order.' using errcode = '42501';
  end if;
  if auth.uid() is not null and me_role = 'marketing' and new.order_id is not null
     and (tg_op = 'INSERT' or new.order_id is distinct from old.order_id) then
    raise exception 'Only admins can put a task on an order.' using errcode = '42501';
  end if;

  select pr.factory_id, pr.admins_only into project_factory, project_admins_only from public.projects pr where pr.id = new.project_id;
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id or new.project_id is distinct from old.project_id) then
    select * into assignee from public.profiles p where p.id = new.assignee_id;
    if assignee.id is null or assignee.role not in ('admin', 'factory', 'marketing', 'designer', 'athlete', 'dealer') or assignee.disabled_at is not null then
      raise exception 'A task can only be assigned to an admin, factory, Marketing, Designer, Athlete or Dealer user whose account is active.';
    end if;
    -- Designer and Dealer users give tasks to themselves, or to MARGEN's admins and Marketing users.
    if auth.uid() is not null and me_role in ('designer', 'dealer') and assignee.id <> auth.uid() and assignee.role not in ('admin', 'marketing') then
      raise exception 'You can give a task to yourself, an admin or a Marketing user.' using errcode = '42501';
    end if;
    if project_factory is not null and not (assignee.role = 'admin' or (assignee.role = 'factory' and assignee.factory_id = project_factory)) then
      raise exception 'A task in a factory''s project can only be assigned to that factory''s users or to admins.';
    end if;
    if coalesce(project_admins_only, false) and assignee.role <> 'admin' then
      raise exception 'A task in an Admins only project can only be assigned to an admin.';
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

-- The flag shows in the project's history.
create or replace function private.log_record_event()
 returns trigger language plpgsql security definer set search_path to ''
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
    fields := array['name', 'description', 'status', 'due_date', 'owner_id', 'admins_only'];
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
