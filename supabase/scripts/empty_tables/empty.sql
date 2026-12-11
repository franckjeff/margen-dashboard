-- Empties the orders, clients, work and logs tables, in one transaction: if any step fails, nothing is removed.
-- Run it with the Supabase execute_sql tool, on MARGEN TEST or MARGEN PROD, only after the user has seen preview.sql
-- and said yes (see .claude/skills/empty-tables/SKILL.md).
--
-- Emptied:
--   orders and requests: orders, order_items, order_prices, order_events, order_file_events, order_requests,
--     order_request_lines;
--   clients: organizations, organization_contacts, factories, factory_contacts, leads, and contacts, except the
--     contacts behind an athlete (athletes are kept, and their email and phone live on their contact);
--   work: tasks, projects, project_delegates, calls, call_contacts, events, event_athletes, and files (the records of
--     the pictures in tasks and calls);
--   logs: email_outbox, app_errors, bug_reports, record_events.
-- Also removed: the notes about those records, and factory and club accounts with their sign-ins.
-- Kept: everything else (items, prices, athletes with their contacts, notes and history, meetings and availability,
-- scrapbooks, settings, and admin, Marketing, Designer, Athlete and Dealer accounts). Files outside the database
-- (OneDrive, stored pictures) are not touched.
--
-- How: the rows go with triggers off (session_replication_role = replica), so deleting them doesn't log history or
-- queue emails; every row that pointed at them is handled by hand above the deletes. Triggers are back on before the
-- sign-ins are deleted, so their accounts' own links clean up after themselves. At the end, every link between tables
-- is checked: any row pointing at a row that's gone stops it and undoes everything.
begin;

create temp table empty_before (tbl text, rows bigint) on commit drop;
create temp table empty_gone_users (id uuid) on commit drop;
create temp table empty_kept_contacts (id uuid) on commit drop;

do $$
declare
  t text;
  n bigint;
  orphans bigint;
  fk record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('select count(*) from public.%I', t) into n;
    insert into empty_before values (t, n);
  end loop;

  insert into empty_kept_contacts select contact_id from public.athletes where contact_id is not null;
  insert into empty_gone_users select id from public.profiles where role in ('factory', 'club');

  set local session_replication_role = replica;

  -- Notes about what's going, and the links to it from what stays.
  delete from public.notes
  where order_id is not null or organization_id is not null or factory_id is not null or lead_id is not null
    or bug_report_id is not null or task_id is not null or project_id is not null
    or (contact_id is not null and contact_id not in (select id from empty_kept_contacts));
  delete from public.note_dismissals where note_id not in (select id from public.notes);
  update public.profiles set organization_id = null, factory_id = null
  where organization_id is not null or factory_id is not null;

  -- Logs.
  delete from public.email_outbox;
  delete from public.app_errors;
  delete from public.bug_reports;
  delete from public.record_events;

  -- Orders and requests.
  delete from public.order_request_lines;
  delete from public.order_requests;
  delete from public.order_items;
  delete from public.order_prices;
  delete from public.order_events;
  delete from public.order_file_events;
  delete from public.orders;

  -- Clients.
  delete from public.organization_contacts;
  delete from public.factory_contacts;
  delete from public.organizations;
  delete from public.factories;
  delete from public.leads;
  delete from public.contacts where id not in (select id from empty_kept_contacts);

  -- Work: tasks, projects, calls and events.
  delete from public.files;
  delete from public.tasks;
  delete from public.project_delegates;
  delete from public.projects;
  delete from public.call_contacts;
  delete from public.calls;
  delete from public.event_athletes;
  delete from public.events;

  set local session_replication_role = origin;

  -- Factory and club accounts, with their sign-ins (their profile and what hangs off it follow from the links).
  delete from auth.users where id in (select id from empty_gone_users);

  -- Every link between public tables must still hold.
  for fk in
    select c.conrelid::regclass as child, c.confrelid::regclass as parent, a.attname as col, pa.attname as pcol
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    join pg_namespace n on n.oid = (select relnamespace from pg_class where oid = c.conrelid)
    where c.contype = 'f' and n.nspname = 'public' and array_length(c.conkey, 1) = 1
  loop
    execute format('select count(*) from %s x where x.%I is not null and not exists (select 1 from %s p where p.%I = x.%I)',
      fk.child, fk.col, fk.parent, fk.pcol, fk.col) into orphans;
    if orphans > 0 then
      raise exception 'Emptying undone: % row(s) of % point at a % that is gone.', orphans, fk.child, fk.parent;
    end if;
  end loop;
end $$;

create temp table empty_after (tbl text, rows bigint) on commit drop;
do $$
declare
  t text;
  n bigint;
begin
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('select count(*) from public.%I', t) into n;
    insert into empty_after values (t, n);
  end loop;
end $$;

select
  case when exists (select 1 from pg_trigger where tgname = 'OnLeadCreated') then 'MARGEN PROD' else 'MARGEN TEST' end as project,
  (select json_object_agg(b.tbl, b.rows - a.rows order by b.tbl) from empty_before b join empty_after a using (tbl) where b.rows <> a.rows) as removed,
  (select count(*) from empty_gone_users) as accounts_removed,
  (select count(*) from public.contacts) as contacts_left;

commit;
