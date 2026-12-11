-- What empty.sql would remove, and which project this is. Changes nothing.
-- Run it with the Supabase execute_sql tool, on MARGEN TEST or MARGEN PROD. Keep it in step with empty.sql.
with kept_contacts as (select contact_id as id from public.athletes where contact_id is not null),
gone_notes as (
  select id from public.notes
  where order_id is not null or organization_id is not null or factory_id is not null or lead_id is not null
    or bug_report_id is not null or task_id is not null or project_id is not null
    or (contact_id is not null and contact_id not in (select id from kept_contacts))
)
select
  case when exists (select 1 from pg_trigger where tgname = 'OnLeadCreated') then 'MARGEN PROD' else 'MARGEN TEST' end as project,
  json_build_object(
    'orders', (select count(*) from public.orders),
    'order lines', (select count(*) from public.order_items),
    'order prices', (select count(*) from public.order_prices),
    'order history', (select count(*) from public.order_events),
    'order file history', (select count(*) from public.order_file_events),
    'order requests', (select count(*) from public.order_requests),
    'order request lines', (select count(*) from public.order_request_lines),
    'organizations', (select count(*) from public.organizations),
    'factories', (select count(*) from public.factories),
    'leads', (select count(*) from public.leads),
    'contacts', (select count(*) from public.contacts where id not in (select id from kept_contacts)),
    'contact links', (select count(*) from public.organization_contacts) + (select count(*) from public.factory_contacts),
    'notes about them', (select count(*) from gone_notes),
    'tasks', (select count(*) from public.tasks),
    'projects', (select count(*) from public.projects),
    'calls', (select count(*) from public.calls),
    'events', (select count(*) from public.events),
    'athletes going to events', (select count(*) from public.event_athletes),
    'pictures in tasks and calls', (select count(*) from public.files),
    'lead, bug, task and project history', (select count(*) from public.record_events),
    'email log', (select count(*) from public.email_outbox),
    'app errors', (select count(*) from public.app_errors),
    'bug reports', (select count(*) from public.bug_reports)
  ) as removed,
  (select count(*) from kept_contacts) as athlete_contacts_kept,
  (select json_agg(json_build_object('email', email, 'role', role) order by role, email)
   from public.profiles where role in ('factory', 'club')) as accounts_removed;
