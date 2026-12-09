-- Who added or deleted each order file through the app. OneDrive only knows the app itself ("SharePoint App"), so the
-- onedrive function records the person here, after checking the file is in the order's folder. Admins see these
-- on the order's Files card ("added by") and in its history; nobody else reads them, as the file names in MARGEN
-- Files can say more than factories and clubs should see.
--
-- When a factory user adds files to Factory Files, each admin gets a "job_sheet_added" email, five minutes later so
-- that several files make one email. Like the other admin emails, each admin can turn it off.
--
-- To undo: supabase/rollbacks/20261210090000_order_file_events_rollback.sql.

create table public.order_file_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  item_id text not null check (char_length(item_id) <= 200),
  part text not null check (part in ('artwork', 'margen', 'factory')),
  name text not null check (char_length(name) <= 300),
  action text not null check (action in ('added', 'deleted')),
  changed_by uuid references public.profiles(id) on delete set null,
  changed_by_name text,
  changed_at timestamptz not null default now()
);
create index order_file_events_order_id_idx on public.order_file_events (order_id, changed_at desc);

alter table public.order_file_events enable row level security;
revoke all on public.order_file_events from anon, authenticated;
grant select on public.order_file_events to authenticated;
create policy "Admins read order file history" on public.order_file_events
  for select to authenticated using ((select private.is_admin()));

-- The person's name, as order history shows it.
create trigger stamp_order_file_event_author
  before insert on public.order_file_events
  for each row execute function private.stamp_order_event_author();

-- The new admin email.
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
                  'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
                  'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
                  'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added'));

create or replace function private.email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added'];
$$;

create or replace function private.admin_email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned',
               'task_done', 'task_note_added', 'bug_reported', 'bug_note_from_reporter', 'job_sheet_added'];
$$;

-- A factory user added a file to Factory Files: one email per admin, unless one for this order is still waiting.
create function private.queue_job_sheet_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.action <> 'added' or new.part <> 'factory'
     or (select p.role from public.profiles p where p.id = new.changed_by) is distinct from 'factory' then
    return null;
  end if;
  insert into public.email_outbox (kind, order_id, recipient_id, recipient_name, recipient_email, send_after)
  select 'job_sheet_added', new.order_id, p.id, nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         lower(btrim(p.email)), now() + interval '5 minutes'
  from public.profiles p
  where p.role = 'admin' and p.disabled_at is null and coalesce(btrim(p.email), '') <> ''
    and not exists (select 1 from public.email_outbox x
                    where x.kind = 'job_sheet_added' and x.order_id = new.order_id and x.recipient_id = p.id
                      and x.status in ('pending', 'sending'));
  return null;
end;
$$;
revoke all on function private.queue_job_sheet_emails() from public, anon, authenticated;
create trigger order_file_events_job_sheet_emails
  after insert on public.order_file_events
  for each row execute function private.queue_job_sheet_emails();

-- The email's details: the order's, and the files factory users added to it in the last day, with who added them.
create function private.job_sheet_email_details(order_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.email_details(job_sheet_email_details.order_id, null, job_sheet_email_details.recipient_id, null)
    || jsonb_build_object(
         'order_id', job_sheet_email_details.order_id,
         'files', (select string_agg(e.name, E'\n' order by e.changed_at)
                   from public.order_file_events e join public.profiles p on p.id = e.changed_by
                   where e.order_id = job_sheet_email_details.order_id and e.action = 'added' and e.part = 'factory'
                     and p.role = 'factory' and e.changed_at > now() - interval '1 day'),
         'added_by', (select string_agg(distinct e.changed_by_name, ', ')
                      from public.order_file_events e join public.profiles p on p.id = e.changed_by
                      where e.order_id = job_sheet_email_details.order_id and e.action = 'added' and e.part = 'factory'
                        and p.role = 'factory' and e.changed_at > now() - interval '1 day'));
$$;
revoke all on function private.job_sheet_email_details(uuid, uuid) from public, anon, authenticated;

-- The sender takes the new email's details from job_sheet_email_details; otherwise as before.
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
                when c.kind = 'job_sheet_added' then private.job_sheet_email_details(c.order_id, c.recipient_id)
                when c.note_id is not null then private.note_email_details(c.note_id, c.recipient_id)
                else private.email_details(c.order_id, c.order_request_id, c.recipient_id, c.contact_id) end)), '[]'::jsonb)
  into emails from claimed c;

  return jsonb_build_object('settings', to_jsonb(settings), 'emails', emails);
end;
$$;
