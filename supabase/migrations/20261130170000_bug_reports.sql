-- Bug reports: anyone who can sign in reports a problem with the app; admins work on it and close it.
--
-- Admins see and change every report. Everyone else sees only their own, and can change nothing on it but
-- reopen it once it's fixed or closed. The conversation is notes on the report (notes.bug_report_id):
-- the person who reported it reads and adds notes on their own reports, except notes an admin marked
-- "admins only" (notes.admins_only), which only admins see.
--
-- Emails, each within a minute:
--   bug_reported            a new report, to every admin but the one who reported it
--   bug_note_from_admin     an admin's note (not admins only), to the person who reported it; the report
--                           waits for their answer
--   bug_note_from_reporter  their note, to the admins; a report waiting for them is back in progress
--   bug_closed              the report is fixed or closed, with the admin's closing note, to the person who
--                           reported it
--
-- To undo all of it: supabase/rollbacks/20261130170000_bug_reports_rollback.sql.

-- Someone who can sign in: a role, and an account that isn't disabled.
create function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role is not null and disabled_at is null
  );
$$;

create table public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 200),
  -- What happened, and what they expected instead.
  description text not null check (length(btrim(description)) between 1 and 10000),
  expected text check (length(expected) <= 10000),
  -- Filled in by the app: where they were, the version, their browser and screen size.
  page text check (length(page) <= 500),
  app_version text check (length(app_version) <= 50),
  user_agent text check (length(user_agent) <= 1000),
  screen text check (length(screen) <= 50),
  status text not null default 'new' check (status in ('new', 'in_progress', 'waiting', 'fixed', 'closed')),
  -- The admin's closing note, and the version with the fix. Only while fixed or closed.
  resolution text check (length(resolution) <= 10000),
  fixed_in text check (length(fixed_in) <= 50),
  reported_by uuid default auth.uid() references public.profiles (id) on delete set null,
  -- Kept on the report: only admins can read other people's profiles.
  reporter_name text,
  reporter_role text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bug_reports_closing_note check (status not in ('fixed', 'closed') or length(btrim(coalesce(resolution, ''))) > 0)
);

create index bug_reports_reported_by_idx on public.bug_reports (reported_by, created_at desc);
create index bug_reports_status_idx on public.bug_reports (status, created_at desc);

alter table public.bug_reports enable row level security;
revoke all on public.bug_reports from anon;

create policy "Admins have full access to bug reports" on public.bug_reports
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy "Users read their bug reports" on public.bug_reports
  for select to authenticated
  using (reported_by = (select auth.uid()) and (select private.is_active_user()));

create policy "Users report bugs" on public.bug_reports
  for insert to authenticated
  with check (reported_by = (select auth.uid()) and (select private.is_active_user()));

-- Only to reopen it: check_bug_report() refuses any other change.
create policy "Users reopen their bug reports" on public.bug_reports
  for update to authenticated
  using (reported_by = (select auth.uid()) and (select private.is_active_user()))
  with check (reported_by = (select auth.uid()));

-- On every save: who reported it, its status's dates, and what a non-admin may change.
create function private.check_bug_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reporter public.profiles;
begin
  if tg_op = 'INSERT' then
    new.reported_by := coalesce(auth.uid(), new.reported_by);
    select * into reporter from public.profiles p where p.id = new.reported_by;
    new.reporter_name := coalesce(nullif(btrim(coalesce(reporter.first_name, '') || ' ' || coalesce(reporter.last_name, '')), ''), reporter.email);
    new.reporter_role := reporter.role;
    new.status := 'new';
    new.resolution := null;
    new.fixed_in := null;
    new.created_at := now();
  else
    -- Changes the database makes itself (a note moving the report on) are let through.
    if auth.uid() is not null and not private.is_admin() and pg_trigger_depth() = 1
       and not (old.status in ('fixed', 'closed') and new.status = 'in_progress'
                and (new.title, new.description, new.expected, new.page, new.app_version, new.user_agent, new.screen)
                    is not distinct from
                    (old.title, old.description, old.expected, old.page, old.app_version, old.user_agent, old.screen)) then
      raise exception 'You can only reopen your bug report once it''s fixed or closed.' using errcode = '42501';
    end if;
    new.reported_by := old.reported_by;
    new.reporter_name := old.reporter_name;
    new.reporter_role := old.reporter_role;
    new.created_at := old.created_at;
  end if;

  if new.status in ('fixed', 'closed') then
    new.resolution := btrim(new.resolution);
    new.fixed_in := nullif(btrim(coalesce(new.fixed_in, '')), '');
    new.closed_at := case when tg_op = 'UPDATE' and old.status in ('fixed', 'closed') then old.closed_at else now() end;
  else
    new.resolution := null;
    new.fixed_in := null;
    new.closed_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger bug_reports_check
  before insert or update on public.bug_reports
  for each row execute function private.check_bug_report();

-- The conversation: notes on the report. "Admins only" notes are for bug reports alone.
alter table public.notes
  add column bug_report_id uuid references public.bug_reports (id) on delete cascade,
  add column admins_only boolean not null default false,
  add constraint notes_admins_only_on_bug_reports check (not admins_only or bug_report_id is not null);
create index notes_bug_report_id_idx on public.notes (bug_report_id);

alter table public.notes drop constraint notes_one_subject;
alter table public.notes add constraint notes_one_subject
  check (num_nonnulls(contact_id, athlete_id, factory_id, organization_id, order_id, lead_id, task_id, bug_report_id) = 1);

create policy "Users read the notes on their bug reports" on public.notes
  for select to authenticated
  using (not admins_only
         and bug_report_id in (select b.id from public.bug_reports b where b.reported_by = (select auth.uid()))
         and (select private.is_active_user()));

create policy "Users add notes to their bug reports" on public.notes
  for insert to authenticated
  with check (created_by = (select auth.uid())
              and not admins_only
              and bug_report_id in (select b.id from public.bug_reports b where b.reported_by = (select auth.uid()))
              and (select private.is_active_user()));

create policy "Users delete their own notes on their bug reports" on public.notes
  for delete to authenticated
  using (created_by = (select auth.uid())
         and bug_report_id in (select b.id from public.bug_reports b where b.reported_by = (select auth.uid()))
         and (select private.is_active_user()));

-- The four bug emails.
alter table public.email_outbox add column bug_report_id uuid references public.bug_reports (id) on delete cascade;
create index email_outbox_bug_report_id_idx on public.email_outbox (bug_report_id);

-- A note's emails also carry its report; the note comes first, so each note gets its own email.
drop index public.email_outbox_one_waiting;
create unique index email_outbox_one_waiting on public.email_outbox
  (kind, coalesce(order_id, order_request_id, lead_id, note_id, task_id, meeting_id, bug_report_id), recipient_email)
  where status in ('pending', 'sending');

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

-- Each admin can choose whether they get bug emails.
create or replace function private.admin_email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned',
               'bug_reported', 'bug_note_from_reporter'];
$$;

-- Queues one bug email to one person (logged as skipped when they have no email address).
create function private.queue_bug_email(kind text, bug_report_id uuid, note_id uuid, recipient_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.email_outbox (kind, bug_report_id, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select queue_bug_email.kind, queue_bug_email.bug_report_id, queue_bug_email.note_id, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.profiles p
  where p.id = queue_bug_email.recipient_id and p.disabled_at is null
  on conflict do nothing;
$$;

-- Every active admin but the one making the change.
create function private.queue_bug_email_to_admins(kind text, bug_report_id uuid, note_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
begin
  for admin_id in
    select p.id from public.profiles p
    where p.role = 'admin' and p.disabled_at is null and p.id is distinct from auth.uid()
  loop
    perform private.queue_bug_email(kind, bug_report_id, note_id, admin_id);
  end loop;
end;
$$;

-- A new report emails the admins; fixing or closing it emails the person who reported it.
create function private.queue_bug_report_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.queue_bug_email_to_admins('bug_reported', new.id, null);
  elsif new.status in ('fixed', 'closed') and old.status not in ('fixed', 'closed')
        and new.reported_by is not null and new.reported_by is distinct from auth.uid() then
    perform private.queue_bug_email('bug_closed', new.id, null, new.reported_by);
  end if;
  return null;
end;
$$;

create trigger bug_reports_queue_emails
  after insert or update of status on public.bug_reports
  for each row execute function private.queue_bug_report_emails();

-- A note on a report: from an admin, it emails the person who reported it and the report waits for them;
-- from them, it emails the admins and a report waiting for them is back in progress. Admins-only notes
-- email nobody.
create function private.queue_bug_note_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  report public.bug_reports;
  from_admin boolean;
begin
  if new.bug_report_id is null or new.admins_only then
    return null;
  end if;
  select * into report from public.bug_reports b where b.id = new.bug_report_id;
  from_admin := exists (select 1 from public.profiles p where p.id = new.created_by and p.role = 'admin');

  if from_admin and report.reported_by is distinct from new.created_by then
    if report.reported_by is not null then
      perform private.queue_bug_email('bug_note_from_admin', report.id, new.id, report.reported_by);
    end if;
    if report.status in ('new', 'in_progress') then
      update public.bug_reports set status = 'waiting' where id = report.id;
    end if;
  elsif report.reported_by is not distinct from new.created_by then
    perform private.queue_bug_email_to_admins('bug_note_from_reporter', report.id, new.id);
    if report.status = 'waiting' then
      update public.bug_reports set status = 'in_progress' where id = report.id;
    end if;
  end if;
  return null;
end;
$$;

create trigger notes_queue_bug_emails
  after insert on public.notes
  for each row execute function private.queue_bug_note_emails();

-- What a bug email shows: the report, and the note when it's about one.
create function private.bug_email_details(bug_report_id uuid, note_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'bug_report_id', b.id,
    'bug_title', b.title,
    'bug_status', b.status,
    'description', b.description,
    'page', b.page,
    'reporter_name', b.reporter_name,
    'reporter_role', b.reporter_role,
    'resolution', b.resolution,
    'fixed_in', b.fixed_in,
    'body', n.body,
    'written_by', n.author_name,
    'first_name', (select p.first_name from public.profiles p where p.id = bug_email_details.recipient_id))
  from public.bug_reports b
  left join public.notes n on n.id = bug_email_details.note_id
  where b.id = bug_email_details.bug_report_id;
$$;

revoke all on function private.is_active_user() from public, anon;
grant execute on function private.is_active_user() to authenticated;
revoke all on function private.check_bug_report() from public, anon, authenticated;
revoke all on function private.queue_bug_email(text, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.queue_bug_email_to_admins(text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.queue_bug_report_emails() from public, anon, authenticated;
revoke all on function private.queue_bug_note_emails() from public, anon, authenticated;
revoke all on function private.bug_email_details(uuid, uuid, uuid) from public, anon, authenticated;

-- The sender gets the details of bug emails too.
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
