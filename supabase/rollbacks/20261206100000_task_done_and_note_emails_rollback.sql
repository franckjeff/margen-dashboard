-- Rolls back 20261206100000_task_done_and_note_emails.sql: no more "task done" and "task note" emails to the admin
-- who created a task. Their logged emails are deleted. Revert the app commit after it (the Email pages then stop
-- listing the two kinds); the old app works with either.
begin;
drop trigger tasks_queue_done_email on public.tasks;
drop trigger notes_queue_task_email on public.notes;
drop function private.queue_task_done_email();
drop function private.queue_task_note_email();
drop function private.queue_task_creator_email(text, uuid, uuid);

delete from public.email_outbox where kind in ('task_done', 'task_note_added');
update public.profiles set muted_email_kinds = array_remove(array_remove(muted_email_kinds, 'task_done'), 'task_note_added')
where muted_email_kinds && array['task_done', 'task_note_added'];
update public.email_settings set disabled_kinds = array_remove(array_remove(disabled_kinds, 'task_done'), 'task_note_added')
where disabled_kinds && array['task_done', 'task_note_added'];

alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
                  'order_note_from_factory', 'order_note_from_admin', 'task_assigned',
                  'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
                  'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed'));

create or replace function private.email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed'];
$$;

create or replace function private.admin_email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned',
               'bug_reported', 'bug_note_from_reporter'];
$$;

create function private.task_email_details(task_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'task_id', t.id,
    'task_title', t.title,
    'body', t.description,
    'due_date', t.due_date,
    'margen_order_id', o.margen_order_id,
    'written_by', t.created_by_name,
    'first_name', (select p.first_name from public.profiles p where p.id = task_email_details.recipient_id))
  from public.tasks t
  left join public.orders o on o.id = t.order_id
  where t.id = task_email_details.task_id;
$$;
revoke all on function private.task_email_details(uuid, uuid) from public, anon, authenticated;

create or replace function public.claim_due_emails(secret text, batch integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
                when c.task_id is not null then private.task_email_details(c.task_id, c.recipient_id)
                when c.meeting_id is not null then private.meeting_email_details(c.meeting_id, c.recipient_id)
                when c.bug_report_id is not null then private.bug_email_details(c.bug_report_id, c.note_id, c.recipient_id)
                when c.kind in ('order_note_from_factory', 'order_note_from_admin')
                  then private.order_note_email_details(c.note_id, c.recipient_id, c.contact_id)
                when c.note_id is not null then private.note_email_details(c.note_id, c.recipient_id)
                else private.email_details(c.order_id, c.order_request_id, c.recipient_id, c.contact_id) end)), '[]'::jsonb)
  into emails from claimed c;

  return jsonb_build_object('settings', to_jsonb(settings), 'emails', emails);
end;
$$;

drop function private.task_email_details(uuid, uuid, uuid);
delete from supabase_migrations.schema_migrations where version = '20261206100000';
commit;
