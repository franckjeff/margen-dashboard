-- Undoes supabase/migrations/20261130170000_bug_reports.sql: removes bug reports.
--
-- Deletes every bug report, its notes and its emails, then puts the notes, the email outbox and the email
-- functions back exactly as they were before. Revert the app commit and redeploy send-emails from the commit
-- before bug reports first (the app reads bug_reports), then run this as one transaction, MARGEN TEST first.
-- It also forgets the migration, so it can be applied again later.

begin;

-- Emails
delete from public.email_outbox where kind like 'bug\_%' or bug_report_id is not null;
update public.email_settings
set disabled_kinds = array(select k from unnest(disabled_kinds) k where k not like 'bug\_%')
where exists (select 1 from unnest(disabled_kinds) k where k like 'bug\_%');
update public.profiles
set muted_email_kinds = array(select k from unnest(muted_email_kinds) k where k not like 'bug\_%')
where exists (select 1 from unnest(muted_email_kinds) k where k like 'bug\_%');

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
                when c.kind in ('order_note_from_factory', 'order_note_from_admin')
                  then private.order_note_email_details(c.note_id, c.recipient_id, c.contact_id)
                when c.note_id is not null then private.note_email_details(c.note_id, c.recipient_id)
                else private.email_details(c.order_id, c.order_request_id, c.recipient_id, c.contact_id) end)), '[]'::jsonb)
  into emails from claimed c;

  return jsonb_build_object('settings', to_jsonb(settings), 'emails', emails);
end;
$$;

create or replace function private.email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled'];
$$;

create or replace function private.admin_email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned'];
$$;

alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
                  'order_note_from_factory', 'order_note_from_admin', 'task_assigned',
                  'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled'));

drop index public.email_outbox_one_waiting;
create unique index email_outbox_one_waiting on public.email_outbox
  (kind, coalesce(order_id, order_request_id, lead_id, note_id, task_id, meeting_id), recipient_email)
  where status in ('pending', 'sending');

alter table public.email_outbox drop column bug_report_id;

-- Notes
drop trigger notes_queue_bug_emails on public.notes;
drop policy "Users read the notes on their bug reports" on public.notes;
drop policy "Users add notes to their bug reports" on public.notes;
drop policy "Users delete their own notes on their bug reports" on public.notes;
delete from public.notes where bug_report_id is not null;
alter table public.notes drop constraint notes_one_subject;
alter table public.notes add constraint notes_one_subject
  check (num_nonnulls(contact_id, athlete_id, factory_id, organization_id, order_id, lead_id, task_id) = 1);
alter table public.notes drop constraint notes_admins_only_on_bug_reports;
alter table public.notes drop column admins_only;
alter table public.notes drop column bug_report_id;

-- Bug reports
drop table public.bug_reports;
drop function private.queue_bug_note_emails();
drop function private.queue_bug_report_emails();
drop function private.queue_bug_email_to_admins(text, uuid, uuid);
drop function private.queue_bug_email(text, uuid, uuid, uuid);
drop function private.bug_email_details(uuid, uuid, uuid);
drop function private.check_bug_report();
drop function private.is_active_user();

delete from supabase_migrations.schema_migrations where version = '20261130170000';

commit;
