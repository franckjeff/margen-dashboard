-- Undoes 20261211130000_projects. Revert the app commit that uses projects first.
-- Each admin's or Marketing user's project they own becomes a task group of theirs again, with its tasks in it.
-- Projects' notes, history, Delegate Admins and emails are lost, and orders and calls leave their projects.
begin;

-- Task groups, back as they were, filled from the projects.
create table public.task_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (btrim(name) <> '' and length(name) <= 60),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index task_groups_user_name_idx on public.task_groups (user_id, lower(btrim(name)));
alter table public.task_groups enable row level security;
create policy "Task users manage their own groups" on public.task_groups
  for all to authenticated
  using ((user_id = (select auth.uid())) and ((select private.my_role()) = any (array['admin', 'factory', 'marketing', 'designer'])))
  with check ((user_id = (select auth.uid())) and ((select private.my_role()) = any (array['admin', 'factory', 'marketing', 'designer'])));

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
create policy "Task users ungroup tasks" on public.task_group_tasks
  for delete to authenticated using (user_id = (select auth.uid()));
create policy "Task users group the tasks they see" on public.task_group_tasks
  for insert to authenticated
  with check ((user_id = (select auth.uid())) and ((select private.my_role()) = any (array['admin', 'factory', 'marketing', 'designer']))
              and (task_id in (select t.id from public.tasks t)));
create policy "Task users read their own grouping" on public.task_group_tasks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Task users move the tasks they grouped" on public.task_group_tasks
  for update to authenticated
  using ((user_id = (select auth.uid())) and ((select private.my_role()) = any (array['admin', 'factory', 'marketing', 'designer'])))
  with check ((user_id = (select auth.uid())) and (task_id in (select t.id from public.tasks t)));

insert into public.task_groups (id, user_id, name, created_at)
select p.id, p.owner_id, left(p.name, 60), p.created_at from public.projects p where p.owner_id is not null
on conflict do nothing;
insert into public.task_group_tasks (user_id, task_id, group_id)
select g.user_id, t.id, g.id from public.tasks t join public.task_groups g on g.id = t.project_id
on conflict do nothing;

-- Emails.
select cron.unschedule('project-due-soon-emails');
delete from public.email_outbox where project_id is not null
  or kind in ('project_owner', 'project_delegate', 'project_due_soon', 'project_note_added');
drop trigger notes_queue_project_email on public.notes;
drop function private.queue_project_note_email();
drop function private.queue_project_due_soon_emails();
drop function private.project_email_details(uuid, uuid, uuid);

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
    and p.role = 'admin' and p.disabled_at is null
    and p.id is distinct from auth.uid()
  on conflict do nothing;
$function$;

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
    'written_by', coalesce(n.author_name, t.created_by_name),
    'assignee_name', (select coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email)
                      from public.profiles a where a.id = t.assignee_id),
    'first_name', (select p.first_name from public.profiles p where p.id = task_email_details.recipient_id))
  from public.tasks t
  left join public.orders o on o.id = t.order_id
  left join public.notes n on n.id = task_email_details.note_id
  where t.id = task_email_details.task_id;
$function$;

create or replace function private.email_kinds()
 returns text[]
 language sql
 immutable
 set search_path to ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added'];
$$;

drop index public.email_outbox_one_waiting;
create unique index email_outbox_one_waiting on public.email_outbox
  (kind, coalesce(order_id, order_request_id, lead_id, note_id, task_id, meeting_id, bug_report_id), recipient_email)
  where status in ('pending', 'sending');
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind = any (array[
  'order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory',
  'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added', 'meeting_proposed', 'meeting_accepted',
  'meeting_declined', 'meeting_cancelled', 'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed',
  'job_sheet_added']));
alter table public.email_outbox drop column project_id;

-- Notes: the rules as they were, one per role and record kind.
delete from public.notes where project_id is not null;
drop policy "People read the notes where they may" on public.notes;
drop policy "People add notes where they may" on public.notes;
drop policy "People delete their own notes where they may" on public.notes;
alter table public.notes drop constraint notes_one_subject;
alter table public.notes drop column project_id;
alter table public.notes add constraint notes_one_subject
  check (num_nonnulls(contact_id, athlete_id, factory_id, organization_id, order_id, lead_id, task_id, bug_report_id) = 1);

create policy "Factory users delete their own order notes" on public.notes for delete to authenticated
  using ((created_by = (select auth.uid())) and (order_id in (select o.id from public.orders o where o.factory_id = (select private.my_factory()))));
create policy "Factory users delete their own task notes" on public.notes for delete to authenticated
  using ((created_by = (select auth.uid())) and (task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid())))
         and ((select private.my_factory()) is not null));
create policy "Marketing and Designer users delete their own task notes" on public.notes for delete to authenticated
  using ((created_by = (select auth.uid())) and (task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid())))
         and ((select private.my_role()) = any (array['marketing', 'designer'])));
create policy "Marketing users delete their own athlete notes" on public.notes for delete to authenticated
  using ((created_by = (select auth.uid())) and (athlete_id is not null) and (select private.is_marketing()));
create policy "Users delete their own notes on their bug reports" on public.notes for delete to authenticated
  using ((created_by = (select auth.uid())) and (bug_report_id in (select b.id from public.bug_reports b where b.reported_by = (select auth.uid())))
         and (select private.is_active_user()));
create policy "Factory users add notes to their orders" on public.notes for insert to authenticated
  with check ((created_by = (select auth.uid())) and (order_id in (select o.id from public.orders o where o.factory_id = (select private.my_factory()))));
create policy "Factory users add notes to their tasks" on public.notes for insert to authenticated
  with check ((created_by = (select auth.uid())) and (task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid())))
              and ((select private.my_factory()) is not null));
create policy "Marketing and Designer users add notes to their tasks" on public.notes for insert to authenticated
  with check ((created_by = (select auth.uid())) and (task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid())))
              and ((select private.my_role()) = any (array['marketing', 'designer'])));
create policy "Marketing users add athlete notes" on public.notes for insert to authenticated
  with check ((created_by = (select auth.uid())) and (athlete_id is not null) and (not admins_only) and (select private.is_marketing()));
create policy "Users add notes to their bug reports" on public.notes for insert to authenticated
  with check ((created_by = (select auth.uid())) and (not admins_only)
              and (bug_report_id in (select b.id from public.bug_reports b where b.reported_by = (select auth.uid())))
              and (select private.is_active_user()));
create policy "Factory users read their orders' notes" on public.notes for select to authenticated
  using (order_id in (select o.id from public.orders o where o.factory_id = (select private.my_factory())));
create policy "Factory users read their tasks' notes" on public.notes for select to authenticated
  using ((task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid()))) and ((select private.my_factory()) is not null));
create policy "Marketing and Designer users read their tasks' notes" on public.notes for select to authenticated
  using ((task_id in (select t.id from public.tasks t where t.assignee_id = (select auth.uid())))
         and ((select private.my_role()) = any (array['marketing', 'designer'])));
create policy "Marketing users read athlete notes" on public.notes for select to authenticated
  using ((athlete_id is not null) and (not admins_only) and (select private.is_marketing()));
create policy "Users read the notes on their bug reports" on public.notes for select to authenticated
  using ((not admins_only) and (bug_report_id in (select b.id from public.bug_reports b where b.reported_by = (select auth.uid())))
         and (select private.is_active_user()));

-- History.
drop trigger tasks_project_history on public.tasks;
drop trigger calls_project_history on public.calls;
drop trigger projects_history on public.projects;
drop trigger project_delegates_history on public.project_delegates;
drop function private.log_project_link();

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
    fields := array['title', 'description', 'status', 'due_date', 'assignee_id', 'order_id'];
    long_fields := array['description'];
  elsif tg_table_name = 'leads' then
    fields := array['first_name', 'last_name', 'organization_name', 'email', 'phone', 'state', 'country', 'source', 'status'];
    long_fields := array[]::text[];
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
      elsif f = 'assignee_id' then
        changes := changes || jsonb_build_object('assignee', jsonb_build_object(
          'from', (select coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email)
                   from public.profiles p where p.id = (old_row ->> f)::uuid),
          'to', (select coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email)
                 from public.profiles p where p.id = (new_row ->> f)::uuid)));
      elsif f = 'order_id' then
        changes := changes || jsonb_build_object('order', jsonb_build_object(
          'from', (select o.margen_order_id from public.orders o where o.id = (old_row ->> f)::uuid),
          'to', (select o.margen_order_id from public.orders o where o.id = (new_row ->> f)::uuid)));
      else
        changes := changes || jsonb_build_object(f, jsonb_build_object('from', old_row -> f, 'to', new_row -> f));
      end if;
    end loop;
    if changes = '{}'::jsonb then
      return null;
    end if;
  end if;

  insert into public.record_events (lead_id, task_id, bug_report_id, action, changes, changed_by)
  values (
    case when tg_table_name = 'leads' then new.id end,
    case when tg_table_name = 'tasks' then new.id end,
    case when tg_table_name = 'bug_reports' then new.id end,
    case when tg_op = 'INSERT' then 'created' else 'updated' end,
    changes,
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$function$;

delete from public.record_events where project_id is not null;
drop policy "People who can see the record see its history" on public.record_events;
alter table public.record_events drop constraint record_events_one_record;
alter table public.record_events drop column project_id;
alter table public.record_events add constraint record_events_one_record check (num_nonnulls(lead_id, task_id, bug_report_id) = 1);
create policy "People who can see the record see its history" on public.record_events
  for select to authenticated
  using (
    ((lead_id is not null) and exists (select 1 from public.leads l where l.id = record_events.lead_id))
    or ((task_id is not null) and exists (select 1 from public.tasks t where t.id = record_events.task_id))
    or ((bug_report_id is not null) and exists (select 1 from public.bug_reports b where b.id = record_events.bug_report_id))
  );

-- Tasks, orders and calls.
drop trigger calls_check_project on public.calls;
drop function private.check_call_project();
drop policy "Project managers manage their projects' tasks" on public.tasks;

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
       and (new.title, new.description, new.due_date, new.assignee_id, new.order_id, new.created_by, new.created_by_name, new.created_at)
           is distinct from
           (old.title, old.description, old.due_date, old.assignee_id, old.order_id, old.created_by, old.created_by_name, old.created_at) then
      raise exception 'You can only change the status of your tasks.' using errcode = '42501';
    end if;
  end if;

  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    select * into assignee from public.profiles p where p.id = new.assignee_id;
    if assignee.id is null or assignee.role not in ('admin', 'factory', 'marketing', 'designer') or assignee.disabled_at is not null then
      raise exception 'A task can only be assigned to an admin, factory, Marketing or Designer user whose account is active.';
    end if;
  end if;

  new.completed_at := case when new.status <> 'done' then null
                           when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at
                           else now() end;
  new.updated_at := now();
  return new;
end;
$function$;

alter table public.tasks drop column project_id, drop column assignee_name;
alter table public.orders drop column project_id;
alter table public.calls drop column project_id;

-- Projects.
drop function public.project_people();
drop table public.project_delegates;
drop table public.projects;
drop function private.queue_project_owner_email();
drop function private.queue_project_delegate_email();
drop function private.queue_project_email(text, uuid, uuid[], uuid);
drop function private.project_managers(uuid);
drop function private.check_project();
drop function private.check_project_delegate();
drop function private.manages_project(uuid);
drop function private.my_task_projects();
drop function private.my_managed_projects();
drop function private.profile_name(uuid);

delete from supabase_migrations.schema_migrations where version = '20261211130000';
commit;
