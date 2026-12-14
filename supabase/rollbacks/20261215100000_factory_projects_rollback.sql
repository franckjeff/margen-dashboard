-- Undo 20261215100000_factory_projects. Revert the app commit first (it lets factory users add projects), then run
-- this. It deletes the factories' own projects, with their tasks: move any worth keeping to an admin
-- owner first (update public.projects set owner_id = '<admin id>', factory_id = null where factory_id is not null).
begin;
delete from public.projects where factory_id is not null;

create or replace function private.my_managed_projects()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.projects p
  where (select private.is_marketing())
    and (p.owner_id = (select auth.uid()) or p.created_by = (select auth.uid())
         or exists (select 1 from public.project_delegates d where d.project_id = p.id and d.user_id = (select auth.uid())));
$$;

drop policy if exists "Factory users add their factory's projects" on public.projects;
drop policy if exists "Factory users read their factory's projects" on public.projects;

create or replace function private.check_project()
returns trigger language plpgsql security definer set search_path = '' as $$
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

create or replace function private.check_task()
returns trigger language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.project_people()
returns table (id uuid, first_name text, last_name text, email text, role text, factory_id uuid, factory_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.email, p.role, p.factory_id, f.name
  from public.profiles p
  left join public.factories f on f.id = p.factory_id
  where coalesce((select private.my_role()) in ('admin', 'marketing'), false)
    and p.role in ('admin', 'marketing', 'designer', 'factory') and p.disabled_at is null
  order by lower(coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email));
$$;

drop policy if exists "Admins, Marketing and factory users add labels" on public.labels;
create policy "Admins and Marketing users add labels" on public.labels
  for insert to authenticated
  with check (((select private.is_admin()) or (select private.is_marketing())) and created_by = (select auth.uid()));

create or replace function private.queue_task_creator_email(kind text, task_id uuid, note_id uuid)
returns void language sql security definer set search_path = '' as $$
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
$$;

drop index if exists public.projects_factory_id_idx;
alter table public.projects drop column factory_id;
delete from supabase_migrations.schema_migrations where version = '20261215100000';
commit;
