-- Meetings: phase 2 of Availability. An admin proposes a time that suits them and another admin; the other
-- admin accepts or declines it in the Dashboard. Either of them can cancel an accepted meeting.
--
-- Emails: the invited admin is told of the proposal ("meeting_proposed"); when it's accepted, both get the
-- meeting with a calendar invite attached ("meeting_accepted"); the proposer is told when it's declined
-- ("meeting_declined"); a cancellation goes to the other person, or to both once it was accepted, with a
-- calendar cancellation ("meeting_cancelled"). Times in emails are in each person's own time zone, which the
-- Availability page saves (profiles.time_zone). These emails can be turned off, not muted per admin.
--
-- Only the two people in a meeting see it. A meeting can't be changed: cancel it and propose another time.
--
-- To undo all of it: supabase/rollbacks/20261128140000_meeting_proposals_rollback.sql.

-- Each person's time zone, e.g. "Europe/Paris". Saved by the Availability page through set_my_time_zone.
alter table public.profiles add column time_zone text;

create function public.set_my_time_zone(time_zone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = set_my_time_zone.time_zone) then
    raise exception 'There''s no time zone called %.', set_my_time_zone.time_zone;
  end if;
  update public.profiles p set time_zone = set_my_time_zone.time_zone
  where p.id = auth.uid() and p.time_zone is distinct from set_my_time_zone.time_zone;
end;
$$;

create table public.meeting_proposals (
  id uuid primary key default gen_random_uuid(),
  proposed_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  proposed_to uuid not null references public.profiles (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 200),
  note text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'cancelled')),
  -- Goes up when the meeting is cancelled, so calendars replace the meeting they were sent.
  sequence integer not null default 0,
  answered_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint meeting_proposals_ends_after_start check (ends_at > starts_at),
  constraint meeting_proposals_not_with_yourself check (proposed_to <> proposed_by)
);

create index meeting_proposals_proposed_by_idx on public.meeting_proposals (proposed_by, starts_at);
create index meeting_proposals_proposed_to_idx on public.meeting_proposals (proposed_to, starts_at);
create index meeting_proposals_cancelled_by_idx on public.meeting_proposals (cancelled_by);

alter table public.meeting_proposals enable row level security;

create policy "Admins read their meetings" on public.meeting_proposals
  for select to authenticated
  using ((proposed_by = (select auth.uid()) or proposed_to = (select auth.uid())) and (select private.is_admin()));

create policy "Admins propose meetings" on public.meeting_proposals
  for insert to authenticated
  with check (proposed_by = (select auth.uid()) and (select private.is_admin()));

create policy "Admins answer or cancel their meetings" on public.meeting_proposals
  for update to authenticated
  using ((proposed_by = (select auth.uid()) or proposed_to = (select auth.uid())) and (select private.is_admin()))
  with check ((proposed_by = (select auth.uid()) or proposed_to = (select auth.uid())) and (select private.is_admin()));

-- On every save: a proposal goes to another admin who can sign in, for a time to come. Afterwards only its status
-- changes: the invited admin accepts or declines it; the proposer can cancel it, and either can cancel it once accepted.
create function private.check_meeting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    new.proposed_by := coalesce(me, new.proposed_by);
    if new.status <> 'proposed' then
      raise exception 'A new meeting starts as proposed.';
    end if;
    if not exists (select 1 from public.profiles p
                   where p.id = new.proposed_to and p.role = 'admin' and p.disabled_at is null) then
      raise exception 'A meeting can only be proposed to another admin whose account is active.';
    end if;
    if new.starts_at <= now() then
      raise exception 'Propose a time that hasn''t passed yet.';
    end if;
    if new.ends_at - new.starts_at > interval '1 day' then
      raise exception 'A meeting can last a day at most.';
    end if;
    new.sequence := 0;
    new.answered_at := null;
    new.cancelled_by := null;
    new.created_at := now();
  else
    if (new.proposed_by, new.proposed_to, new.title, new.note, new.starts_at, new.ends_at, new.created_at)
       is distinct from (old.proposed_by, old.proposed_to, old.title, old.note, old.starts_at, old.ends_at, old.created_at) then
      raise exception 'A meeting can''t be changed. Cancel it and propose another time.';
    end if;
    if new.status is distinct from old.status then
      if me is not null and not (
           (old.status = 'proposed' and new.status in ('accepted', 'declined') and me = old.proposed_to)
        or (old.status = 'proposed' and new.status = 'cancelled' and me = old.proposed_by)
        or (old.status = 'accepted' and new.status = 'cancelled' and me in (old.proposed_by, old.proposed_to))) then
        raise exception 'You can''t make this meeting %.', new.status using errcode = '42501';
      end if;
      if new.status = 'accepted' and old.starts_at <= now() then
        raise exception 'This meeting''s time has passed.';
      end if;
      if new.status in ('accepted', 'declined') then
        new.answered_at := now();
      end if;
      if new.status = 'cancelled' then
        new.cancelled_by := me;
        new.sequence := old.sequence + 1;
      end if;
    else
      new.sequence := old.sequence;
      new.answered_at := old.answered_at;
      new.cancelled_by := old.cancelled_by;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger meeting_proposals_check
  before insert or update on public.meeting_proposals
  for each row execute function private.check_meeting();

-- The meeting emails.
alter table public.email_outbox add column meeting_id uuid references public.meeting_proposals (id) on delete cascade;
create index email_outbox_meeting_id_idx on public.email_outbox (meeting_id);

drop index public.email_outbox_one_waiting;
create unique index email_outbox_one_waiting on public.email_outbox
  (kind, coalesce(order_id, order_request_id, lead_id, note_id, task_id, meeting_id), recipient_email)
  where status in ('pending', 'sending');

alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
                  'order_note_from_factory', 'order_note_from_admin', 'task_assigned',
                  'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled'));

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

-- Queues one meeting email for one person.
create function private.queue_meeting_email(kind text, meeting_id uuid, recipient_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.email_outbox (kind, meeting_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select queue_meeting_email.kind, queue_meeting_email.meeting_id, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         now()
  from public.profiles p
  where p.id = queue_meeting_email.recipient_id
  on conflict do nothing;
$$;

create function private.queue_meeting_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.queue_meeting_email('meeting_proposed', new.id, new.proposed_to);
  elsif new.status is distinct from old.status then
    if new.status = 'accepted' then
      perform private.queue_meeting_email('meeting_accepted', new.id, new.proposed_by);
      perform private.queue_meeting_email('meeting_accepted', new.id, new.proposed_to);
    elsif new.status = 'declined' then
      perform private.queue_meeting_email('meeting_declined', new.id, new.proposed_by);
    elsif new.status = 'cancelled' then
      -- Once accepted, it's in both calendars, so both get the cancellation.
      if old.status = 'accepted' or new.cancelled_by is distinct from new.proposed_by then
        perform private.queue_meeting_email('meeting_cancelled', new.id, new.proposed_by);
      end if;
      if old.status = 'accepted' or new.cancelled_by is distinct from new.proposed_to then
        perform private.queue_meeting_email('meeting_cancelled', new.id, new.proposed_to);
      end if;
    end if;
  end if;
  return null;
end;
$$;

create trigger meeting_proposals_queue_emails
  after insert or update of status on public.meeting_proposals
  for each row execute function private.queue_meeting_emails();

-- What a meeting email shows, for the person it goes to: times in their time zone, the proposer's if theirs
-- isn't known yet, else UTC.
create function private.meeting_email_details(meeting_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'meeting_id', m.id,
    'meeting_title', m.title,
    'body', m.note,
    'starts_at', m.starts_at,
    'ends_at', m.ends_at,
    'sequence', m.sequence,
    -- Only an accepted meeting was sent to calendars, so only its cancellation comes with a calendar cancellation.
    'was_accepted', m.answered_at is not null and m.status in ('accepted', 'cancelled'),
    'time_zone', coalesce(r.time_zone, a.time_zone, 'UTC'),
    'first_name', r.first_name,
    'proposer_name', coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email),
    'proposer_email', a.email,
    'invitee_name', coalesce(nullif(btrim(coalesce(b.first_name, '') || ' ' || coalesce(b.last_name, '')), ''), b.email),
    'invitee_email', b.email,
    'cancelled_by', coalesce(nullif(btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), ''), c.email),
    'with_name', case when meeting_email_details.recipient_id = m.proposed_by
                      then coalesce(nullif(btrim(coalesce(b.first_name, '') || ' ' || coalesce(b.last_name, '')), ''), b.email)
                      else coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email) end)
  from public.meeting_proposals m
  join public.profiles a on a.id = m.proposed_by
  join public.profiles b on b.id = m.proposed_to
  left join public.profiles c on c.id = m.cancelled_by
  left join public.profiles r on r.id = meeting_email_details.recipient_id
  where m.id = meeting_email_details.meeting_id;
$$;

revoke all on function private.check_meeting() from public, anon, authenticated;
revoke all on function private.queue_meeting_email(text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.queue_meeting_emails() from public, anon, authenticated;
revoke all on function private.meeting_email_details(uuid, uuid) from public, anon, authenticated;
revoke all on function public.set_my_time_zone(text) from public, anon;
grant execute on function public.set_my_time_zone(text) to authenticated;

-- The sender gets the details of meeting emails too.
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
