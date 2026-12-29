-- Design files, versions and reviews on design tasks (the ones with the Design label).
--
-- Admins approve OneDrive folders for each Designer (design_locations). A design task works in one of them, or in a
-- folder inside one (task_designs), where each version of the design has a folder: V1, V2… The design-files edge
-- function reads and writes OneDrive, and asks design_access() what the signed-in user may do. The Designer sends a
-- version for review (design_reviews): the task goes to its creator, who approves it or asks for changes.

-- The Design label, known by its purpose, so it can be renamed.
alter table public.labels add column purpose text check (purpose in ('design'));
create unique index labels_purpose_key on public.labels (purpose) where purpose is not null;
update public.labels set purpose = 'design' where lower(btrim(name)) = 'design';

create function private.keep_label_purpose() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.purpose is not null and auth.uid() is not null then
      raise exception 'The % label marks the tasks with design files, so it can''t be deleted. You can rename it.', old.name using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    new.purpose := old.purpose;
  else
    new.purpose := case when lower(btrim(new.name)) = 'design' and not exists (select 1 from public.labels l where l.purpose = 'design') then 'design' end;
  end if;
  return new;
end;
$$;
create trigger labels_keep_purpose before insert or update or delete on public.labels
  for each row execute function private.keep_label_purpose();
insert into public.labels (name, color) select 'Design', 'pink' where not exists (select 1 from public.labels where purpose = 'design');

create function private.is_design_task(task uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.task_labels tl join public.labels l on l.id = tl.label_id where tl.task_id = task and l.purpose = 'design');
$$;

-- The folders approved for each Designer. Removed ones stay, with who removed them. Only the design-files function
-- adds them, once it has checked the folder in OneDrive. path is under MARGEN's top folder, for showing.
create table public.design_locations (
  id uuid primary key default gen_random_uuid(),
  designer_id uuid not null references public.profiles (id) on delete cascade,
  folder_id text not null,
  path text not null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_by_name text,
  approved_at timestamptz not null default now(),
  removed_by uuid references public.profiles (id) on delete set null,
  removed_by_name text,
  removed_at timestamptz
);
create unique index design_locations_one_each on public.design_locations (designer_id, folder_id) where removed_at is null;
create index design_locations_approved_by_idx on public.design_locations (approved_by);
create index design_locations_removed_by_idx on public.design_locations (removed_by);

-- A design task's Designer (kept while someone else reviews it), its folder, and where its review stands.
create table public.task_designs (
  task_id uuid primary key references public.tasks (id) on delete cascade,
  designer_id uuid references public.profiles (id) on delete set null,
  designer_name text,
  location_id uuid references public.design_locations (id) on delete set null,
  folder_id text,
  path text,
  state text check (state in ('in_review', 'changes_requested', 'approved')),
  reviewer_id uuid references public.profiles (id) on delete set null,
  reviewer_name text,
  updated_at timestamptz not null default now()
);
create index task_designs_designer_id_idx on public.task_designs (designer_id);
create index task_designs_location_id_idx on public.task_designs (location_id);
create index task_designs_reviewer_id_idx on public.task_designs (reviewer_id);

-- Each version sent for review, with its files exactly as they were: [{id, name, size, tag}].
create table public.design_reviews (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  version_folder_id text not null,
  version_name text not null,
  files jsonb not null check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) > 0),
  message text,
  status text not null default 'in_review' check (status in ('in_review', 'withdrawn', 'changes_requested', 'approved')),
  sent_by uuid references public.profiles (id) on delete set null,
  sent_by_name text,
  sent_at timestamptz not null default now(),
  reviewer_id uuid references public.profiles (id) on delete set null,
  reviewer_name text,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_by_name text,
  decided_at timestamptz,
  note text
);
create unique index design_reviews_one_open on public.design_reviews (task_id) where status = 'in_review';
create index design_reviews_task_id_idx on public.design_reviews (task_id, sent_at desc);
create index design_reviews_version_idx on public.design_reviews (version_folder_id);
create index design_reviews_sent_by_idx on public.design_reviews (sent_by);
create index design_reviews_reviewer_id_idx on public.design_reviews (reviewer_id);
create index design_reviews_decided_by_idx on public.design_reviews (decided_by);

-- Who added a file or folder through the Dashboard: OneDrive only knows the app. Only the edge function reads it.
create table public.design_files (
  item_id text primary key,
  task_id uuid references public.tasks (id) on delete set null,
  added_by uuid references public.profiles (id) on delete set null,
  added_by_name text,
  added_at timestamptz not null default now()
);
create index design_files_task_id_idx on public.design_files (task_id);
create index design_files_added_by_idx on public.design_files (added_by);

-- Who sees what.
create function private.sees_design(task uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_design_task(task) and (
    private.my_role() = 'admin'
    or exists (
      select 1 from public.tasks t left join public.task_designs d on d.task_id = t.id
      where t.id = task and t.id not in (select private.admins_only_tasks())
        and ((private.my_role() = 'designer' and d.designer_id = auth.uid())
             or (private.my_role() = 'marketing' and (t.created_by = auth.uid() or d.reviewer_id = auth.uid()
                                                      or t.project_id in (select private.my_managed_projects()))))));
$$;
-- The design tasks a Designer works on, whoever has them now: a task in review is with its reviewer.
create function private.my_design_tasks() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select d.task_id from public.task_designs d
  where d.designer_id = auth.uid() and private.my_role() = 'designer' and private.is_design_task(d.task_id);
$$;
revoke all on function private.keep_label_purpose(), private.is_design_task(uuid), private.sees_design(uuid), private.my_design_tasks() from public, anon;
grant execute on function private.is_design_task(uuid), private.sees_design(uuid), private.my_design_tasks() to authenticated;

alter table public.design_locations enable row level security;
alter table public.task_designs enable row level security;
alter table public.design_reviews enable row level security;
alter table public.design_files enable row level security;
revoke all on public.design_locations, public.task_designs, public.design_reviews, public.design_files from anon, authenticated;
grant select on public.design_locations, public.task_designs, public.design_reviews to authenticated;
create policy "Admins read design folders, Marketing and Designers those in use" on public.design_locations for select to authenticated
  using ((select private.my_role()) = 'admin'
         or (removed_at is null and ((select private.my_role()) = 'marketing'
                                     or (designer_id = (select auth.uid()) and (select private.my_role()) = 'designer'))));
create policy "People who see a task's design read it" on public.task_designs for select to authenticated using (private.sees_design(task_id));
create policy "People who see a task's design read its reviews" on public.design_reviews for select to authenticated using (private.sees_design(task_id));
create policy "A design task's Designer reads it" on public.tasks for select to authenticated
  using (id in (select private.my_design_tasks()));

create trigger read_only_while_viewing_as before insert or delete or update on public.design_locations
  for each statement execute function private.refuse_while_viewing_as();
create trigger read_only_while_viewing_as before insert or delete or update on public.task_designs
  for each statement execute function private.refuse_while_viewing_as();
create trigger read_only_while_viewing_as before insert or delete or update on public.design_reviews
  for each statement execute function private.refuse_while_viewing_as();
create trigger read_only_while_viewing_as before insert or delete or update on public.design_files
  for each statement execute function private.refuse_while_viewing_as();

-- Keeps a design task's Designer up to date: whoever it's given to, when they're a Designer. A new Designer keeps the
-- folder only when it's inside one of their own.
create function private.sync_task_design(task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person public.profiles;
  design public.task_designs;
  place public.design_locations;
begin
  if not private.is_design_task(task) then return; end if;
  insert into public.task_designs (task_id) values (task) on conflict do nothing;
  select * into design from public.task_designs d where d.task_id = task for update;
  select p.* into person from public.tasks t join public.profiles p on p.id = t.assignee_id where t.id = task;
  if person.role = 'designer' and design.designer_id is distinct from person.id then
    select l.* into place from public.design_locations l
    where l.designer_id = person.id and l.removed_at is null and starts_with(design.path || '/', l.path || '/')
    order by length(l.path) desc limit 1;
    update public.task_designs d
    set designer_id = person.id, designer_name = private.profile_name(person.id), location_id = place.id,
        folder_id = case when place.id is not null then d.folder_id end, path = case when place.id is not null then d.path end,
        state = null, reviewer_id = null, reviewer_name = null, updated_at = now()
    where d.task_id = task;
  elsif design.state = 'in_review' and person.id is not null and person.id is distinct from design.reviewer_id
        and person.id is distinct from design.designer_id then
    -- Given to someone else by hand while in review: they review it.
    update public.task_designs d set reviewer_id = person.id, reviewer_name = private.profile_name(person.id), updated_at = now() where d.task_id = task;
    update public.design_reviews r set reviewer_id = person.id, reviewer_name = private.profile_name(person.id) where r.task_id = task and r.status = 'in_review';
  end if;
end;
$$;

create function private.task_design_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('margen.design_step', true), '') <> '' then return null; end if;
  if tg_op = 'UPDATE' and old.status = 'done' and new.status <> 'done' then
    -- Reopened: the approval stays in the history, and the next version needs its own review.
    update public.task_designs d set state = null, updated_at = now() where d.task_id = new.id and d.state = 'approved';
  end if;
  if tg_op = 'UPDATE' and new.assignee_id is distinct from old.assignee_id then
    perform private.sync_task_design(new.id);
  end if;
  return null;
end;
$$;
create trigger tasks_design_changed after update of assignee_id, status on public.tasks
  for each row execute function private.task_design_changed();

create function private.design_label_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if private.is_design_task(new.task_id) then perform private.sync_task_design(new.task_id); end if;
    return null;
  end if;
  -- Not when the task itself is being deleted.
  if auth.uid() is not null and exists (select 1 from public.labels l where l.id = old.label_id and l.purpose = 'design')
     and exists (select 1 from public.tasks t where t.id = old.task_id) then
    if exists (select 1 from public.task_designs d where d.task_id = old.task_id and d.state = 'in_review') then
      raise exception 'This design is in review: approve it or ask for changes before taking the Design label off.' using errcode = '42501';
    end if;
    if private.is_automation(auth.uid()) then
      raise exception 'An automation account can''t take the Design label off a task.' using errcode = '42501';
    end if;
  end if;
  return old;
end;
$$;
create trigger task_labels_design_added after insert on public.task_labels for each row execute function private.design_label_changed();
create trigger task_labels_design_removed before delete on public.task_labels for each row execute function private.design_label_changed();

-- The tasks that have the label today.
insert into public.task_designs (task_id, designer_id, designer_name)
select t.id, p.id, private.profile_name(p.id)
from public.tasks t left join public.profiles p on p.id = t.assignee_id and p.role = 'designer'
where private.is_design_task(t.id);

-- Tasks: a design task is finished by approving its design, and stays with its reviewer until they decide.
-- margen.design_step is set only inside the steps below ('review' or 'close').
create or replace function private.check_task() returns trigger
language plpgsql security definer set search_path = '' as $function$
declare
  author public.profiles;
  assignee public.profiles;
  project_factory uuid;
  project_admins_only boolean;
  mine uuid := (select private.my_factory());
  me_role text := (select private.my_role());
  design_step boolean := coalesce(current_setting('margen.design_step', true), '') <> '';
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    select * into author from public.profiles p where p.id = new.created_by;
    new.created_by_name := coalesce(nullif(btrim(coalesce(author.first_name, '') || ' ' || coalesce(author.last_name, '')), ''), author.email);
    new.created_at := now();
  else
    if auth.uid() is not null and not design_step and not private.is_admin()
       and not (old.project_id is not null and old.project_id in (select private.my_managed_projects()))
       and not (old.created_by is not distinct from auth.uid() and me_role in ('marketing', 'designer', 'dealer'))
       and (new.title, new.description, new.due_date, new.assignee_id, new.order_id, new.project_id, new.created_by, new.created_by_name, new.created_at)
           is distinct from
           (old.title, old.description, old.due_date, old.assignee_id, old.order_id, old.project_id, old.created_by, old.created_by_name, old.created_at) then
      raise exception 'You can only change the status of your tasks.' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'UPDATE' and auth.uid() is not null and not design_step
     and (new.status is distinct from old.status or new.assignee_id is distinct from old.assignee_id) and private.is_design_task(new.id) then
    if new.status = 'done' and old.status <> 'done' then
      raise exception 'A design task is done once its design is approved. An admin can also close it with a reason, on its page.' using errcode = '42501';
    end if;
    if old.status = 'done' and new.status <> 'done' and me_role = 'designer' then
      raise exception 'This design is finished. Ask MARGEN to reopen the task.' using errcode = '42501';
    end if;
    if new.assignee_id is distinct from old.assignee_id
       and exists (select 1 from public.task_designs d where d.task_id = new.id and d.state = 'in_review')
       and not exists (select 1 from public.profiles p where p.id = new.assignee_id and p.role in ('admin', 'marketing') and not p.automation) then
      raise exception 'This design is in review: approve it or ask for changes first. Meanwhile it can only be given to an admin or Marketing user.' using errcode = '42501';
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

-- Emails: one for each review step, in place of the usual "task assigned", "task done" and "note added" ones.
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added', 'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled', 'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added', 'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention', 'event_added', 'social_submitted', 'social_decided', 'social_changes_requested', 'social_note_added', 'design_review', 'design_approved', 'design_changes_requested'));

create or replace function private.email_kinds() returns text[]
language sql immutable set search_path = '' as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
               'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention',
               'event_added',
               'social_submitted', 'social_decided', 'social_changes_requested', 'social_note_added',
               'design_review', 'design_approved', 'design_changes_requested'];
$$;
create or replace function private.admin_email_kinds() returns text[]
language sql immutable set search_path = '' as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned',
               'task_done', 'task_note_added', 'bug_reported', 'bug_note_from_reporter', 'job_sheet_added', 'event_added', 'social_submitted',
               'design_review'];
$$;

create or replace function private.queue_task_emails() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assignee_id is null or new.assignee_id is not distinct from auth.uid()
     or coalesce(current_setting('margen.design_step', true), '') = 'review'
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

create or replace function private.queue_task_done_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'done' and old.status <> 'done' and coalesce(current_setting('margen.design_step', true), '') <> 'review' then
    perform private.queue_task_creator_email('task_done', new.id, null);
  end if;
  return null;
end;
$$;

create or replace function private.queue_task_note_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.task_id is null or coalesce(current_setting('margen.design_step', true), '') = 'review' then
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
  -- And a design task's Designer, while someone else has it to review.
  join public.profiles p on p.id in (t.created_by, t.assignee_id)
    or (p.role = 'designer' and private.is_design_task(t.id)
        and p.id = (select d.designer_id from public.task_designs d where d.task_id = t.id))
  where t.id = new.task_id
    and p.role in ('admin', 'marketing', 'factory', 'designer') and p.disabled_at is null
    and p.id is distinct from new.created_by
    and p.id is distinct from auth.uid()
  on conflict do nothing;
  return null;
end;
$$;

create function private.queue_design_email(kind text, task uuid, person uuid, note uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.email_outbox (kind, task_id, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select queue_design_email.kind, queue_design_email.task, queue_design_email.note, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.profiles p
  where p.id = queue_design_email.person and p.disabled_at is null and p.id is distinct from auth.uid()
  on conflict do nothing;
$$;

create or replace function private.task_email_details(task_id uuid, recipient_id uuid, note_id uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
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
    'first_name', (select p.first_name from public.profiles p where p.id = task_email_details.recipient_id),
    'design_version', r.version_name,
    'design_files', (select string_agg(f ->> 'name', E'\n' order by f ->> 'name') from jsonb_array_elements(r.files) f),
    'design_message', r.message,
    'design_note', r.note,
    'sent_by', r.sent_by_name,
    'decided_by', r.decided_by_name)
  from public.tasks t
  left join public.orders o on o.id = t.order_id
  left join public.projects pr on pr.id = t.project_id
  left join public.notes n on n.id = task_email_details.note_id
  left join lateral (select x.* from public.design_reviews x where x.task_id = t.id order by x.sent_at desc limit 1) r on true
  where t.id = task_email_details.task_id;
$$;

-- A design task's Designer can be tagged in its notes, whoever has it.
create or replace function private.may_mention(person uuid, subject text, subject_id uuid, admins_only boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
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
                  and (exists (select 1 from public.tasks t where t.id = subject_id and t.assignee_id = person)
                       or (private.is_design_task(subject_id)
                           and exists (select 1 from public.task_designs d where d.task_id = subject_id and d.designer_id = person))))
              or (subject = 'bug_report_id'
                  and exists (select 1 from public.bug_reports b where b.id = subject_id and b.reported_by = person))
            ))
      )
  );
$$;

create function private.log_design(task uuid, what text) returns void
language sql security definer set search_path = '' as $$
  insert into public.record_events (task_id, action, changes, changed_by)
  values (task, 'updated', jsonb_build_object('design', jsonb_build_object('to', what)), (select p.id from public.profiles p where p.id = auth.uid()));
$$;

-- Who reviews a task's design: its creator, or the person an automation account works for. Null when that's nobody who
-- can (the Designer then chooses an admin).
create function private.design_reviewer(task uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id
  from public.tasks t
  join public.profiles c on c.id = t.created_by
  join public.profiles p on p.id = case when c.automation then c.works_for else c.id end
  left join public.projects pr on pr.id = t.project_id
  where t.id = task and p.disabled_at is null and not p.automation
    and (p.role = 'admin' or (p.role = 'marketing' and not coalesce(pr.admins_only, false) and pr.factory_id is null));
$$;

-- The project of a design task keeps its name for the Designer while the task is with its reviewer.
create or replace function private.my_task_projects() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct t.project_id from public.tasks t join public.projects p on p.id = t.project_id
  where (t.assignee_id = (select auth.uid()) or t.id in (select private.my_design_tasks()))
    and not p.admins_only and (select private.my_role()) is not null;
$$;

-- What the signed-in user may do with a task's design: the design-files function asks this before everything it does.
create function public.design_access(p_task uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t public.tasks;
  d public.task_designs;
  place public.design_locations;
  me text := private.my_role();
  mine boolean;
  manages boolean;
  reviewer uuid;
begin
  if me is null or not private.sees_design(p_task) then return null; end if;
  select * into t from public.tasks x where x.id = p_task;
  select * into d from public.task_designs x where x.task_id = p_task;
  select * into place from public.design_locations l where l.id = d.location_id and l.removed_at is null and l.designer_id = d.designer_id;
  mine := me = 'designer' and d.designer_id = auth.uid();
  manages := me = 'admin' or t.created_by = auth.uid() or (me = 'marketing' and t.project_id in (select private.my_managed_projects()));
  reviewer := private.design_reviewer(p_task);
  return jsonb_build_object(
    'designer_id', d.designer_id,
    'designer_name', d.designer_name,
    'state', d.state,
    'location_id', place.id,
    'location_folder_id', place.folder_id,
    'folder_id', case when place.id is not null then d.folder_id end,
    'path', case when place.id is not null then d.path end,
    -- Marketing sees the task's folder; admins and the Designer the whole approved folder it's in.
    'root_id', case when place.id is null then null when me = 'marketing' then d.folder_id else place.folder_id end,
    'can_add', place.id is not null and (me = 'admin' or (mine and t.status <> 'done')),
    'can_choose', manages and d.designer_id is not null and d.state is distinct from 'in_review',
    'can_delete', me = 'admin',
    'can_send', mine and place.id is not null and t.status <> 'done' and d.state is distinct from 'in_review',
    'reviewer_id', reviewer,
    'reviewer_name', private.profile_name(reviewer));
end;
$$;

create function public.remove_design_location(p_location uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_role() is distinct from 'admin' or private.is_automation(auth.uid()) then
    raise exception 'Only admins can remove a Designer''s folder.' using errcode = '42501';
  end if;
  update public.design_locations l
  set removed_at = now(), removed_by = auth.uid(), removed_by_name = private.profile_name(auth.uid())
  where l.id = p_location and l.removed_at is null;
end;
$$;

-- Sends a version for review: records it, gives the task to its reviewer with a note, and emails them, all together.
-- Only the design-files function calls it, once it has read the version's files in OneDrive; p_user is who asked.
create function public.send_design_review(p_user uuid, p_task uuid, p_folder text, p_version text, p_files jsonb, p_message text, p_reviewer uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  d public.task_designs;
  reviewer uuid;
  review_id uuid;
  new_note uuid;
  reviewer_called text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  select * into t from public.tasks x where x.id = p_task for update;
  select * into d from public.task_designs x where x.task_id = p_task for update;
  if t.id is null or private.my_role() is distinct from 'designer' or d.designer_id is distinct from p_user or not private.is_design_task(p_task) then
    raise exception 'Only the task''s Designer can send it for review.' using errcode = '42501';
  end if;
  if d.state = 'in_review' then raise exception 'This design is already in review.'; end if;
  if t.status = 'done' then raise exception 'This task is done. Ask MARGEN to reopen it.'; end if;
  if d.folder_id is null or not exists (select 1 from public.design_locations l where l.id = d.location_id and l.removed_at is null and l.designer_id = p_user) then
    raise exception 'This task needs a folder first.';
  end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) = 0 then
    raise exception 'Add your design to % first.', p_version;
  end if;
  if exists (select 1 from public.design_reviews r where r.version_folder_id = p_folder and r.status <> 'withdrawn') then
    raise exception '% has already been reviewed. Make a new version for your changes.', p_version;
  end if;
  reviewer := private.design_reviewer(p_task);
  if reviewer is null then
    select p.id into reviewer from public.profiles p where p.id = p_reviewer and p.role = 'admin' and p.disabled_at is null and not p.automation;
    if reviewer is null then raise exception 'Choose an admin to review it.'; end if;
  end if;
  reviewer_called := private.profile_name(reviewer);

  perform set_config('margen.design_step', 'review', true);
  insert into public.design_reviews (task_id, version_folder_id, version_name, files, message, sent_by, sent_by_name, reviewer_id, reviewer_name)
  values (p_task, p_folder, p_version, p_files, nullif(btrim(p_message), ''), p_user, private.profile_name(p_user), reviewer, reviewer_called)
  returning id into review_id;
  insert into public.notes (task_id, body, created_by)
  values (p_task, format('@%s Please review %s:%s%s', reviewer_called, p_version,
            (select string_agg(E'\n- ' || (f ->> 'name'), '' order by f ->> 'name') from jsonb_array_elements(p_files) f),
            coalesce(E'\n\n' || nullif(btrim(p_message), ''), '')), p_user)
  returning id into new_note;
  insert into public.note_mentions (note_id, user_id, mentioned_name) values (new_note, reviewer, reviewer_called) on conflict do nothing;
  update public.task_designs x set state = 'in_review', reviewer_id = reviewer, reviewer_name = reviewer_called, updated_at = now() where x.task_id = p_task;
  update public.tasks x set assignee_id = reviewer, status = 'todo' where x.id = p_task;
  perform private.log_design(p_task, format('%s sent for review to %s', p_version, reviewer_called));
  perform private.queue_design_email('design_review', p_task, reviewer, new_note);
  perform set_config('margen.design_step', '', true);
  return review_id;
end;
$$;

-- What becomes of a version in review: withdrawn (by its Designer), changes_requested or approved. All of it in one step.
create function public.decide_design_review(p_review uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.design_reviews;
  t public.tasks;
  d public.task_designs;
  me text := private.my_role();
  back uuid;
  new_note uuid;
  said text := nullif(btrim(p_note), '');
begin
  if p_decision not in ('withdrawn', 'changes_requested', 'approved') then raise exception 'Say what you decided.'; end if;
  -- The task first, like send_design_review, so the two can't wait for each other.
  select x.* into t from public.tasks x join public.design_reviews y on y.task_id = x.id where y.id = p_review for update of x;
  select * into d from public.task_designs x where x.task_id = t.id for update;
  select * into r from public.design_reviews x where x.id = p_review for update;
  if t.id is null or not private.sees_design(t.id) then raise exception 'That review isn''t there, or isn''t yours to see.' using errcode = '42501'; end if;
  if p_decision = 'withdrawn' then
    if me is distinct from 'designer' or d.designer_id is distinct from auth.uid() then
      raise exception 'Only the Designer can take their design back.' using errcode = '42501';
    end if;
  elsif private.is_automation(auth.uid()) or not coalesce(me = 'admin' or (me = 'marketing' and d.reviewer_id = auth.uid()), false) then
    raise exception 'Only the reviewer or an admin can decide on a design.' using errcode = '42501';
  end if;
  if r.status <> 'in_review' then raise exception 'This review is already closed. Look at the task again.' using errcode = 'P0002'; end if;
  if p_decision = 'changes_requested' and said is null then raise exception 'Say what needs to change.'; end if;

  perform set_config('margen.design_step', 'review', true);
  -- Back to the Designer, when they can still have it.
  select p.id into back from public.profiles p left join public.projects pr on pr.id = t.project_id
  where p.id = d.designer_id and p.role = 'designer' and p.disabled_at is null and not coalesce(pr.admins_only, false) and pr.factory_id is null;
  update public.design_reviews x
  set status = p_decision, note = said, decided_by = auth.uid(), decided_by_name = private.profile_name(auth.uid()), decided_at = now()
  where x.id = r.id;
  if said is not null and p_decision <> 'withdrawn' then
    insert into public.notes (task_id, body, created_by)
    values (t.id, format('%s: %s', case p_decision when 'approved' then r.version_name || ' approved' else 'Changes needed on ' || r.version_name end, said), auth.uid())
    returning id into new_note;
  end if;
  update public.task_designs x
  set state = nullif(p_decision, 'withdrawn'), reviewer_id = null, reviewer_name = null, updated_at = now() where x.task_id = t.id;
  update public.tasks x
  set assignee_id = coalesce(back, x.assignee_id), status = case p_decision when 'approved' then 'done' else 'in_progress' end
  where x.id = t.id;
  perform private.log_design(t.id, case p_decision when 'approved' then r.version_name || ' approved'
    when 'withdrawn' then r.version_name || ' taken back from review' else 'Changes requested on ' || r.version_name end);
  if p_decision = 'withdrawn' then
    update public.email_outbox o set status = 'cancelled', last_error = 'Not sent: the design was taken back.'
    where o.task_id = t.id and o.kind = 'design_review' and o.status = 'pending';
  else
    perform private.queue_design_email(case p_decision when 'approved' then 'design_approved' else 'design_changes_requested' end, t.id, d.designer_id, new_note);
  end if;
  perform set_config('margen.design_step', '', true);
end;
$$;

-- An admin finishes a design task that has no approved design, saying why.
create function public.close_design_task(p_task uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_role() is distinct from 'admin' or private.is_automation(auth.uid()) then
    raise exception 'Only admins can close a design task without an approved design.' using errcode = '42501';
  end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'Say why it''s closed without an approved design.'; end if;
  if exists (select 1 from public.task_designs d where d.task_id = p_task and d.state = 'in_review') then
    raise exception 'This design is in review: approve it or ask for changes first.';
  end if;
  perform set_config('margen.design_step', 'close', true);
  update public.tasks t set status = 'done' where t.id = p_task and t.status <> 'done' and private.is_design_task(t.id);
  if not found then raise exception 'That task isn''t an open design task.'; end if;
  perform private.log_design(p_task, 'Closed without an approved design: ' || btrim(p_reason));
  perform set_config('margen.design_step', '', true);
end;
$$;

revoke all on function private.sync_task_design(uuid), private.task_design_changed(), private.design_label_changed(),
  private.queue_design_email(text, uuid, uuid, uuid), private.log_design(uuid, text), private.design_reviewer(uuid) from public, anon, authenticated;
revoke all on function public.design_access(uuid), public.remove_design_location(uuid), public.close_design_task(uuid, text),
  public.decide_design_review(uuid, text, text), public.send_design_review(uuid, uuid, text, text, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.design_access(uuid), public.remove_design_location(uuid), public.close_design_task(uuid, text),
  public.decide_design_review(uuid, text, text) to authenticated;
grant execute on function public.send_design_review(uuid, uuid, text, text, jsonb, text, uuid) to service_role;
