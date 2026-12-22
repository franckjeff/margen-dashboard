-- A Designer or Dealer user couldn't save a task of theirs that an admin had put in a project or on an order (not
-- even its status): the rule that their tasks aren't in a project or about an order refused every save. It now only
-- stops them putting a task in a project or on an order themselves; a task an admin put there stays as it is, and
-- they change what they may (its status), as on any task given to them. Otherwise check_task is unchanged.
create or replace function private.check_task()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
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

  if auth.uid() is not null and me_role in ('designer', 'dealer')
     and ((new.project_id is not null and (tg_op = 'INSERT' or new.project_id is distinct from old.project_id))
          or (new.order_id is not null and (tg_op = 'INSERT' or new.order_id is distinct from old.order_id))) then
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
