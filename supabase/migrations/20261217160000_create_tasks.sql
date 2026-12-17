-- Create a task: Marketing, Designer and Dealer users create tasks, from the Dashboard or My tasks.
-- Designer and Dealer users give them to themselves, an admin or a Marketing user, outside projects and orders.
-- Marketing users also create tasks outside projects (and still inside the projects they manage).
-- Whoever creates a task can edit it and its labels. Dealer users can now be given tasks, like Designers.

create policy "Marketing, Designer and Dealer users add tasks" on public.tasks for insert to authenticated
  with check (created_by = (select auth.uid()) and project_id is null
              and (select private.my_role()) = any (array['marketing', 'designer', 'dealer']));
create policy "Task creators read the tasks they created" on public.tasks for select to authenticated
  using (created_by = (select auth.uid()) and (select private.my_role()) = any (array['marketing', 'designer', 'dealer']));
create policy "Task creators change the tasks they created" on public.tasks for update to authenticated
  using (created_by = (select auth.uid()) and (select private.my_role()) = any (array['marketing', 'designer', 'dealer']))
  with check (created_by = (select auth.uid()));

alter policy "Marketing, Designer and Athlete users read their tasks" on public.tasks
  using ((assignee_id = (select auth.uid())) and ((select private.my_role()) = any (array['marketing', 'designer', 'athlete', 'dealer'])));
alter policy "Marketing, Designer and Athlete users read their tasks" on public.tasks rename to "People read the tasks given to them";
alter policy "Marketing, Designer and Athlete users update their tasks" on public.tasks
  using ((assignee_id = (select auth.uid())) and ((select private.my_role()) = any (array['marketing', 'designer', 'athlete', 'dealer'])))
  with check (assignee_id = (select auth.uid()));
alter policy "Marketing, Designer and Athlete users update their tasks" on public.tasks rename to "People update the tasks given to them";

create policy "Task creators label their tasks" on public.task_labels for insert to authenticated
  with check (task_id in (select t.id from public.tasks t where t.created_by = (select auth.uid())));
create policy "Task creators unlabel their tasks" on public.task_labels for delete to authenticated
  using (task_id in (select t.id from public.tasks t where t.created_by = (select auth.uid())));

create or replace function private.check_task()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  author public.profiles;
  assignee public.profiles;
  project_factory uuid;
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

  select pr.factory_id into project_factory from public.projects pr where pr.id = new.project_id;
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

create or replace function public.project_people()
 returns table(id uuid, first_name text, last_name text, email text, role text, factory_id uuid, factory_name text)
 language sql stable security definer set search_path to ''
as $function$
  select p.id, p.first_name, p.last_name, p.email, p.role, p.factory_id, f.name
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
$function$;
