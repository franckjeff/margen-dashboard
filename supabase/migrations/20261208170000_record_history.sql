-- History for leads, tasks and bug reports, like order and athlete history: one row when a record is added and one
-- each time someone changes it, with who did it, when, and what changed. A trigger writes it, so every change is kept
-- whichever page, email answer or import made it. People who can see the record see its history (the record's own
-- access rules apply); nobody can write or change it through the API. It goes with its record when that's deleted.
-- Records added before today start without history.
--
-- changes holds { field: { "from": old, "to": new } } for the fields that changed:
--   tasks        title, description, status, due_date, assignee, order
--   leads        first_name, last_name, organization_name, email, phone, state, country, source, status
--   bug_reports  title, description, expected, status, resolution, fixed_in
-- Long texts (a task's description, a bug report's description and expected) are only marked as changed: { }.
-- The person a task is for and its order are kept by name and order number, as people read them, so the history
-- still reads right after they're renamed or deleted, and a factory user needn't see other people's profiles.
-- A new record's row holds its first status only.
--
-- To undo: supabase/rollbacks/20261208170000_record_history_rollback.sql.

create table public.record_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  bug_report_id uuid references public.bug_reports(id) on delete cascade,
  action text not null check (action in ('created', 'updated')),
  changes jsonb not null default '{}'::jsonb,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_by_name text,
  changed_at timestamptz not null default now(),
  constraint record_events_one_record check (num_nonnulls(lead_id, task_id, bug_report_id) = 1)
);
create index record_events_lead_id_idx on public.record_events (lead_id, changed_at desc);
create index record_events_task_id_idx on public.record_events (task_id, changed_at desc);
create index record_events_bug_report_id_idx on public.record_events (bug_report_id, changed_at desc);
create index record_events_changed_by_idx on public.record_events (changed_by);

alter table public.record_events enable row level security;

create policy "People who can see the record see its history" on public.record_events
  for select to authenticated
  using (
    (lead_id is not null and exists (select 1 from public.leads l where l.id = lead_id))
    or (task_id is not null and exists (select 1 from public.tasks t where t.id = task_id))
    or (bug_report_id is not null and exists (select 1 from public.bug_reports b where b.id = bug_report_id))
  );

revoke all on public.record_events from anon;
revoke insert, update, delete on public.record_events from authenticated;

create function private.log_record_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
    -- Null when the change came from outside the app (the website's lead form, the SQL editor).
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$$;
revoke all on function private.log_record_event() from public, anon, authenticated;

create trigger leads_history
  after insert or update on public.leads
  for each row execute function private.log_record_event();
create trigger tasks_history
  after insert or update on public.tasks
  for each row execute function private.log_record_event();
create trigger bug_reports_history
  after insert or update on public.bug_reports
  for each row execute function private.log_record_event();

-- The name of whoever made the change, kept after their account is deleted (as order history does).
create trigger stamp_record_event_author
  before insert on public.record_events
  for each row execute function private.stamp_order_event_author();
