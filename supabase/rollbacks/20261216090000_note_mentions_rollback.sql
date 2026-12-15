-- Undoes 20261216090000_note_mentions. Revert the app commit first (Notes and the Dashboard read mentions), then run
-- this, then redeploy send-emails from the commit before. Notes keep their text; who they tagged is lost, and any
-- mention emails still waiting are dropped.
begin;
delete from public.email_outbox where kind = 'note_mention';
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind = any (array[
  'order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory',
  'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added', 'meeting_proposed', 'meeting_accepted',
  'meeting_declined', 'meeting_cancelled', 'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed',
  'job_sheet_added', 'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added']));
create or replace function private.email_kinds()
 returns text[]
 language sql
 immutable
 set search_path to ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
               'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added'];
$$;
-- claim_due_emails: its note_mention line does nothing once no such email is left, so it can stay.
drop function private.mention_email_details(uuid, uuid);
drop function public.mention_done(uuid);
drop function public.mention_in_note(uuid, uuid[]);
drop table public.note_mentions;
drop function public.mentionable_people(text, uuid, boolean);
drop function private.may_mention(uuid, text, uuid, boolean);
delete from supabase_migrations.schema_migrations where version = '20261216090000';
commit;
