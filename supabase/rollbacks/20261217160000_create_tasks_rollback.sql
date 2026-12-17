-- Undoes 20261217160000_create_tasks.sql: only admins, and Marketing users in the projects they manage, create tasks
-- again, and Dealers can't be given tasks. Reassign Dealers' tasks first; tasks others created stay, edited by admins.
drop policy "Marketing, Designer and Dealer users add tasks" on public.tasks;
drop policy "Task creators read the tasks they created" on public.tasks;
drop policy "Task creators change the tasks they created" on public.tasks;
drop policy "Task creators label their tasks" on public.task_labels;
drop policy "Task creators unlabel their tasks" on public.task_labels;
alter policy "People read the tasks given to them" on public.tasks
  using ((assignee_id = (select auth.uid())) and ((select private.my_role()) = any (array['marketing', 'designer', 'athlete'])));
alter policy "People read the tasks given to them" on public.tasks rename to "Marketing, Designer and Athlete users read their tasks";
alter policy "People update the tasks given to them" on public.tasks
  using ((assignee_id = (select auth.uid())) and ((select private.my_role()) = any (array['marketing', 'designer', 'athlete'])))
  with check (assignee_id = (select auth.uid()));
alter policy "People update the tasks given to them" on public.tasks rename to "Marketing, Designer and Athlete users update their tasks";

create or replace function private.check_task()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  author public.profiles;
  assignee public.profiles;
  project_factory uuid;
  mine uuid := (select private.my_factory());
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

  if mine is not null and new.order_id is not null and (tg_op = 'INSERT' or new.order_id is distinct from old.order_id)
     and not exists (select 1 from public.orders o where o.id = new.order_id and o.factory_id = mine) then
    raise exception 'A task can only be about one of your factory''s orders.' using errcode = '42501';
  end if;

  select pr.factory_id into project_factory from public.projects pr where pr.id = new.project_id;
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id or new.project_id is distinct from old.project_id) then
    select * into assignee from public.profiles p where p.id = new.assignee_id;
    if assignee.id is null or assignee.role not in ('admin', 'factory', 'marketing', 'designer', 'athlete') or assignee.disabled_at is not null then
      raise exception 'A task can only be assigned to an admin, factory, Marketing, Designer or Athlete user whose account is active.';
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
          and p.role in ('admin', 'marketing', 'designer', 'factory', 'athlete'))
         or ((select private.my_factory()) is not null
             and (p.role = 'admin' or (p.role = 'factory' and p.factory_id = (select private.my_factory())))))
  order by lower(coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email));
$function$;

delete from supabase_migrations.schema_migrations where version = '20261217160000';
