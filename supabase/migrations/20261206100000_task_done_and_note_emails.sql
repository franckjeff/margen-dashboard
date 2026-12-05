-- Two task emails to the admin who created a task:
--   - "task_done": the task was marked done by someone else (usually the person it's for);
--   - "task_note_added": someone else added a note to it.
-- Only admins create tasks, so these are admin emails: each admin can turn them off on the Email page. Nothing is
-- sent when the admin does it themselves, or when their account is disabled.
--
-- To undo: supabase/rollbacks/20261206100000_task_done_and_note_emails_rollback.sql.

alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
                  'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
                  'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
                  'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed'));

create or replace function private.email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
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
               'task_done', 'task_note_added', 'bug_reported', 'bug_note_from_reporter'];
$$;

-- Queues one task email to the admin who created the task, unless they're the one doing it or their account is
-- disabled. A note's email carries the note too, so each note gets its own email.
create function private.queue_task_creator_email(kind text, task_id uuid, note_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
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
$$;

-- A task marked done.
create function private.queue_task_done_email()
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

create trigger tasks_queue_done_email
  after update of status on public.tasks
  for each row execute function private.queue_task_done_email();

-- A note on a task, from anyone but the admin who created it.
create function private.queue_task_note_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_id is not null
     and new.created_by is distinct from (select t.created_by from public.tasks t where t.id = new.task_id) then
    perform private.queue_task_creator_email('task_note_added', new.task_id, new.id);
  end if;
  return null;
end;
$$;

create trigger notes_queue_task_email
  after insert on public.notes
  for each row execute function private.queue_task_note_email();

-- What a task email shows: the task, who it's for, and the note when it's about one.
create or replace function private.task_email_details(task_id uuid, recipient_id uuid, note_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
$$;
drop function private.task_email_details(uuid, uuid);

revoke all on function private.queue_task_creator_email(text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.queue_task_done_email() from public, anon, authenticated;
revoke all on function private.queue_task_note_email() from public, anon, authenticated;
revoke all on function private.task_email_details(uuid, uuid, uuid) from public, anon, authenticated;

-- The sender gets a task note's note too.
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
                when c.task_id is not null then private.task_email_details(c.task_id, c.recipient_id, c.note_id)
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
