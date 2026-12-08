-- Undoes 20261208170000_record_history.sql: removes the history of leads, tasks and bug reports. Revert the app commit
-- first, so nothing asks for the table. The history recorded so far is lost.
begin;
drop trigger bug_reports_history on public.bug_reports;
drop trigger tasks_history on public.tasks;
drop trigger leads_history on public.leads;
drop function private.log_record_event();
drop table public.record_events;
delete from supabase_migrations.schema_migrations where version = '20261208170000';
commit;
