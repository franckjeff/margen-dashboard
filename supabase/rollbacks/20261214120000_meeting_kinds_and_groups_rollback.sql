-- Undoes 20261214120000_meeting_kinds_and_groups: free times without a kind, and meetings between two people again.
-- Revert the app commit first. A meeting with several people keeps only the first person invited; kinds, places and
-- call links are lost. A meeting that's on becomes accepted if that person accepted it, else proposed.

drop function public.propose_meeting(text, text, text, text, text, timestamptz, timestamptz, uuid[]);
drop function public.answer_meeting(uuid, text);
drop function public.cancel_meeting(uuid);
drop policy "Admins and Marketing read their meetings" on public.meeting_proposals;

alter table public.meeting_proposals add column proposed_to uuid references public.profiles (id) on delete cascade;
alter table public.meeting_proposals add column answered_at timestamptz;
update public.meeting_proposals m set proposed_to = p.user_id, answered_at = p.answered_at
from (select distinct on (meeting_id) meeting_id, user_id, answered_at, answer from public.meeting_people
      order by meeting_id, user_id) p
where p.meeting_id = m.id;
delete from public.meeting_proposals where proposed_to is null;
alter table public.meeting_proposals drop constraint meeting_proposals_status_check;
update public.meeting_proposals m set status = case
  when m.status = 'cancelled' then 'cancelled'
  when exists (select 1 from public.meeting_people p where p.meeting_id = m.id and p.user_id = m.proposed_to and p.answer = 'accepted') then 'accepted'
  when exists (select 1 from public.meeting_people p where p.meeting_id = m.id and p.user_id = m.proposed_to and p.answer = 'declined') then 'declined'
  else 'proposed' end;
alter table public.meeting_proposals alter column status set default 'proposed';
alter table public.meeting_proposals add constraint meeting_proposals_status_check check (status in ('proposed', 'accepted', 'declined', 'cancelled'));
alter table public.meeting_proposals alter column proposed_to set not null;
alter table public.meeting_proposals add constraint meeting_proposals_not_with_yourself check (proposed_to <> proposed_by);
create index meeting_proposals_proposed_to_idx on public.meeting_proposals (proposed_to, starts_at);

drop policy "Admins and Marketing read who's in their meetings" on public.meeting_people;
drop table public.meeting_people;
drop function private.my_meetings();
alter table public.meeting_proposals drop column kind, drop column place, drop column call_link;

create policy "Admins and Marketing propose meetings" on public.meeting_proposals
  for insert to authenticated
  with check (proposed_by = (select auth.uid()) and (select private.is_call_user()));
create policy "Admins and Marketing read their meetings" on public.meeting_proposals
  for select to authenticated
  using ((proposed_by = (select auth.uid()) or proposed_to = (select auth.uid())) and (select private.is_call_user()));
create policy "Admins and Marketing answer or cancel their meetings" on public.meeting_proposals
  for update to authenticated
  using ((proposed_by = (select auth.uid()) or proposed_to = (select auth.uid())) and (select private.is_call_user()))
  with check ((proposed_by = (select auth.uid()) or proposed_to = (select auth.uid())) and (select private.is_call_user()));

create or replace function private.check_meeting()
returns trigger
language plpgsql
security definer
set search_path to ''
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
                   where p.id = new.proposed_to and p.role in ('admin', 'marketing') and p.disabled_at is null) then
      raise exception 'A meeting can only be proposed to an admin or Marketing user whose account is active.';
    end if;
    if new.proposed_to = new.proposed_by then
      raise exception 'Propose the meeting to someone else.';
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

create or replace function private.meeting_email_details(meeting_id uuid, recipient_id uuid)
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
revoke all on function private.queue_meeting_emails() from public, anon, authenticated;
revoke all on function private.meeting_email_details(uuid, uuid) from public, anon, authenticated;

alter table public.availability_blocks drop column kind;
create or replace function public.set_my_availability(from_time timestamptz, to_time timestamptz, blocks jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not private.is_call_user() then
    raise exception 'Only admins and Marketing users can set their availability.' using errcode = '42501';
  end if;
  if to_time <= from_time or to_time - from_time > interval '8 days' then
    raise exception 'Free times are saved one week at a time.';
  end if;
  if jsonb_typeof(coalesce(blocks, '[]'::jsonb)) <> 'array' then
    raise exception 'The free times must be a list.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(blocks, '[]'::jsonb)) b
    where (b ->> 'starts_at')::timestamptz < from_time or (b ->> 'ends_at')::timestamptz > to_time
  ) then
    raise exception 'A free time is outside the week being saved.';
  end if;

  delete from public.availability_blocks a
  where a.user_id = auth.uid()
    and ((a.starts_at >= from_time and a.starts_at < to_time) or a.ends_at < now() - interval '30 days');

  insert into public.availability_blocks (user_id, starts_at, ends_at)
  select auth.uid(), (b ->> 'starts_at')::timestamptz, (b ->> 'ends_at')::timestamptz
  from jsonb_array_elements(coalesce(blocks, '[]'::jsonb)) b;
end;
$$;

revoke all on function public.set_my_availability(timestamptz, timestamptz, jsonb) from public, anon;
grant execute on function public.set_my_availability(timestamptz, timestamptz, jsonb) to authenticated;


delete from supabase_migrations.schema_migrations where version = '20261214120000';
