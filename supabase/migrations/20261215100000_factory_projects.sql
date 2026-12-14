-- Factory users start and run their own projects. A factory's project belongs to that factory: every user at the
-- factory manages it (details, status, labels, tasks, notes) and admins can step in. Marketing users see it but
-- don't change it. Its tasks go to the factory's own users or to admins. Only admins put orders in projects, and
-- only admins delete projects, as before.

alter table public.projects add column factory_id uuid references public.factories (id) on delete cascade;
create index projects_factory_id_idx on public.projects (factory_id) where factory_id is not null;

-- The projects someone runs: a Marketing user's own (owner, creator, Delegate Admin), and a factory user's factory's.
create or replace function private.my_managed_projects()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.projects p
  where ((select private.is_marketing())
         and (p.owner_id = (select auth.uid()) or p.created_by = (select auth.uid())
              or exists (select 1 from public.project_delegates d where d.project_id = p.id and d.user_id = (select auth.uid()))))
     or (p.factory_id is not null and p.factory_id = (select private.my_factory()));
$$;

-- Read directly too, so a factory user sees the project they've just added (my_managed_projects() can't yet).
create policy "Factory users read their factory's projects" on public.projects
  for select to authenticated
  using (factory_id is not null and factory_id = (select private.my_factory()));

create policy "Factory users add their factory's projects" on public.projects
  for insert to authenticated
  with check ((select private.my_factory()) is not null
              and created_by = (select auth.uid())
              and factory_id = (select private.my_factory()));

-- A factory user's project is their factory's, and theirs to own. Owners: admins and Marketing users, or a user of
-- the project's factory. Only admins change the owner or the factory.
create or replace function private.check_project()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner public.profiles;
  mine uuid := (select private.my_factory());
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

  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id or new.factory_id is distinct from old.factory_id) then
    select * into owner from public.profiles p where p.id = new.owner_id;
    if owner.id is null or owner.disabled_at is not null
       or not (owner.role in ('admin', 'marketing') or (owner.role = 'factory' and owner.factory_id = new.factory_id)) then
      raise exception 'A project''s owner must be an admin or Marketing user, or a user of its factory, whose account is active.' using errcode = '23514';
    end if;
  end if;
  new.owner_name := case when new.owner_id is null then null
                         when tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then old.owner_name
                         else private.profile_name(new.owner_id) end;
  new.updated_at := now();
  return new;
end;
$$;

-- Tasks: in a factory's project they go to that factory's users or to admins. A factory user's task can only be about
-- one of their factory's orders.
create or replace function private.check_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    if assignee.id is null or assignee.role not in ('admin', 'factory', 'marketing', 'designer') or assignee.disabled_at is not null then
      raise exception 'A task can only be assigned to an admin, factory, Marketing or Designer user whose account is active.';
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
$$;

-- The people a task can go to: for admins and Marketing users, every active admin, Marketing, Designer and factory
-- user; for a factory user, the admins and their own factory's users.
create or replace function public.project_people()
returns table (id uuid, first_name text, last_name text, email text, role text, factory_id uuid, factory_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.first_name, p.last_name, p.email, p.role, p.factory_id, f.name
  from public.profiles p
  left join public.factories f on f.id = p.factory_id
  where p.disabled_at is null
    and ((coalesce((select private.my_role()) in ('admin', 'marketing'), false)
          and p.role in ('admin', 'marketing', 'designer', 'factory'))
         or ((select private.my_factory()) is not null
             and (p.role = 'admin' or (p.role = 'factory' and p.factory_id = (select private.my_factory())))))
  order by lower(coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email));
$$;

-- Whoever can edit a project or task can make a label for it: factory users too, now.
drop policy "Admins and Marketing users add labels" on public.labels;
create policy "Admins, Marketing and factory users add labels" on public.labels
  for insert to authenticated
  with check (((select private.is_admin()) or (select private.is_marketing()) or (select private.my_factory()) is not null)
              and created_by = (select auth.uid()));

-- Factory users who give a task get told when it's done or has a new note, like admins and Marketing users.
create or replace function private.queue_task_creator_email(kind text, task_id uuid, note_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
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
    and p.role in ('admin', 'marketing', 'factory') and p.disabled_at is null
    and p.id is distinct from auth.uid()
  on conflict do nothing;
$$;
