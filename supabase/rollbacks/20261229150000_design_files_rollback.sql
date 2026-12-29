-- Undoes 20261229150000_design_files.sql. Revert its commit and redeploy send-emails from the commit before it first,
-- and take the design-files function down. The files stay in OneDrive; the app forgets the approved folders, which folder
-- each task has, and the reviews. Tasks and notes stay as they are, and a task in review stays with its reviewer.
begin;
drop trigger tasks_design_changed on public.tasks;
drop trigger task_labels_design_added on public.task_labels;
drop trigger task_labels_design_removed on public.task_labels;
drop trigger labels_keep_purpose on public.labels;
drop policy "A design task's Designer reads it" on public.tasks;

delete from public.email_outbox where kind in ('design_review', 'design_approved', 'design_changes_requested');
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added', 'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled', 'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added', 'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention', 'event_added', 'social_submitted', 'social_decided', 'social_changes_requested', 'social_note_added'));
update public.email_settings set disabled_kinds = array(select k from unnest(disabled_kinds) k where k not like 'design\_%') where exists (select 1 from unnest(disabled_kinds) k where k like 'design\_%');
update public.profiles set muted_email_kinds = array(select k from unnest(muted_email_kinds) k where k not like 'design\_%') where exists (select 1 from unnest(muted_email_kinds) k where k like 'design\_%');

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

create or replace function private.email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
               'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention',
               'event_added',
               'social_submitted', 'social_decided', 'social_changes_requested', 'social_note_added'];
$$;

create or replace function private.admin_email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned',
               'task_done', 'task_note_added', 'bug_reported', 'bug_note_from_reporter', 'job_sheet_added', 'event_added', 'social_submitted'];
$$;

create or replace function private.queue_task_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is null or new.assignee_id is not distinct from auth.uid()
     or (tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id) then
    return null;
  end if;
  insert into public.email_outbox (kind, task_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select 'task_assigned', new.id, p.id, nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.profiles p
  where p.id = new.assignee_id
  on conflict do nothing;
  return null;
end;
$$;

create or replace function private.queue_task_done_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'done' and old.status <> 'done' then
    perform private.queue_task_creator_email('task_done', new.id, null);
  end if;
  return null;
end;
$$;

create or replace function private.queue_task_note_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_id is null then
    return null;
  end if;
  insert into public.email_outbox (kind, task_id, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select 'task_note_added', t.id, new.id, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.tasks t
  join public.profiles p on p.id in (t.created_by, t.assignee_id)
  where t.id = new.task_id
    and p.role in ('admin', 'marketing', 'factory', 'designer') and p.disabled_at is null
    and p.id is distinct from new.created_by
    and p.id is distinct from auth.uid()
  on conflict do nothing;
  return null;
end;
$$;

create or replace function private.task_email_details(task_id uuid, recipient_id uuid, note_id uuid default null::uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'task_id', t.id,
    'task_number', t.number,
    'task_title', t.title,
    'body', coalesce(n.body, t.description),
    'due_date', t.due_date,
    'margen_order_id', o.margen_order_id,
    'project_name', pr.name,
    'written_by', coalesce(n.author_name, t.created_by_name),
    'assignee_name', (select coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email)
                      from public.profiles a where a.id = t.assignee_id),
    'for_assignee', task_email_details.recipient_id is not distinct from t.assignee_id
                    and task_email_details.recipient_id is distinct from t.created_by,
    'first_name', (select p.first_name from public.profiles p where p.id = task_email_details.recipient_id))
  from public.tasks t
  left join public.orders o on o.id = t.order_id
  left join public.projects pr on pr.id = t.project_id
  left join public.notes n on n.id = task_email_details.note_id
  where t.id = task_email_details.task_id;
$function$;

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
              (p.role = 'marketing' and subject in ('project_id', 'task_id', 'athlete_id', 'social_post_id'))
              or (p.role = 'designer' and subject = 'task_id'
                  and exists (select 1 from public.tasks t where t.id = subject_id and t.assignee_id = person))
              or (subject = 'bug_report_id'
                  and exists (select 1 from public.bug_reports b where b.id = subject_id and b.reported_by = person))
            ))
      )
  );
$function$;

create or replace function private.my_task_projects()
 returns setof uuid language sql stable security definer set search_path to ''
as $function$
  select distinct t.project_id from public.tasks t join public.projects p on p.id = t.project_id
  where t.assignee_id = (select auth.uid()) and not p.admins_only and (select private.my_role()) is not null;
$function$;

drop function public.design_access(uuid), public.remove_design_location(uuid), public.close_design_task(uuid, text),
  public.decide_design_review(uuid, text, text), public.send_design_review(uuid, uuid, text, text, jsonb, text, uuid);
drop table public.design_files, public.design_reviews, public.task_designs, public.design_locations;
drop function private.sync_task_design(uuid), private.task_design_changed(), private.design_label_changed(), private.keep_label_purpose(),
  private.queue_design_email(text, uuid, uuid, uuid), private.log_design(uuid, text), private.design_reviewer(uuid),
  private.my_design_tasks(), private.sees_design(uuid), private.is_design_task(uuid);
drop index public.labels_purpose_key;
alter table public.labels drop column purpose;
delete from supabase_migrations.schema_migrations where version = '20261229150000';
notify pgrst, 'reload schema';
commit;
