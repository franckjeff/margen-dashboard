-- Availability, part 3: free times by kind (Call, In person or Either) and meetings with several people.
--
-- Free times: each one says how the person can meet then. Existing free times become Either.
--
-- Meetings: the person who proposes one (proposed_by) invites one or more active admins or Marketing users
-- (meeting_people), as a Call (with an optional link) or In person (with an optional place). A meeting is on from the
-- start, like a calendar invite: everyone gets the invite, and each person accepts or declines (and can change their
-- answer) until it starts. Only the person who proposed it cancels it. Meetings are made, answered and cancelled through
-- propose_meeting, answer_meeting and cancel_meeting, which check who's asking; nobody writes the tables directly.
--
-- Emails (same kinds as before): "meeting_proposed" with the calendar invite goes to everyone in it, the person who
-- proposed it too; "meeting_accepted" or "meeting_declined" tells the person who proposed it about an answer;
-- "meeting_cancelled" with a calendar cancellation goes to everyone invited.
--
-- To undo it: supabase/rollbacks/20261214120000_meeting_kinds_and_groups_rollback.sql.

-- 1. Free times by kind.
alter table public.availability_blocks
  add column kind text not null default 'either' check (kind in ('call', 'in_person', 'either'));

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
  if exists (
    select 1 from jsonb_array_elements(coalesce(blocks, '[]'::jsonb)) b
    where coalesce(b ->> 'kind', 'either') not in ('call', 'in_person', 'either')
  ) then
    raise exception 'A free time is for a call, in person, or either.';
  end if;

  delete from public.availability_blocks a
  where a.user_id = auth.uid()
    and ((a.starts_at >= from_time and a.starts_at < to_time) or a.ends_at < now() - interval '30 days');

  insert into public.availability_blocks (user_id, starts_at, ends_at, kind)
  select auth.uid(), (b ->> 'starts_at')::timestamptz, (b ->> 'ends_at')::timestamptz, coalesce(b ->> 'kind', 'either')
  from jsonb_array_elements(coalesce(blocks, '[]'::jsonb)) b;
end;
$$;

revoke all on function public.set_my_availability(timestamptz, timestamptz, jsonb) from public, anon;
grant execute on function public.set_my_availability(timestamptz, timestamptz, jsonb) to authenticated;

-- 2. Meetings: how and where, and who's in them.
alter table public.meeting_proposals
  add column kind text not null default 'call' check (kind in ('call', 'in_person')),
  add column place text check (length(place) <= 200),
  add column call_link text check (length(call_link) <= 500);

create table public.meeting_people (
  meeting_id uuid not null references public.meeting_proposals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  answer text not null default 'invited' check (answer in ('invited', 'accepted', 'declined')),
  answered_at timestamptz,
  primary key (meeting_id, user_id)
);
create index meeting_people_user_id_idx on public.meeting_people (user_id);

-- The meetings so far: the person each was proposed to is now its one invited person.
insert into public.meeting_people (meeting_id, user_id, answer, answered_at)
select m.id, m.proposed_to,
       case m.status when 'accepted' then 'accepted' when 'declined' then 'declined' else 'invited' end,
       m.answered_at
from public.meeting_proposals m;

drop trigger meeting_proposals_check on public.meeting_proposals;
drop trigger meeting_proposals_queue_emails on public.meeting_proposals;
drop function private.check_meeting();
drop function private.queue_meeting_emails();
drop policy "Admins and Marketing propose meetings" on public.meeting_proposals;
drop policy "Admins and Marketing read their meetings" on public.meeting_proposals;
drop policy "Admins and Marketing answer or cancel their meetings" on public.meeting_proposals;

-- A meeting is on or cancelled; a declined two-person meeting is off.
alter table public.meeting_proposals drop constraint meeting_proposals_status_check;
update public.meeting_proposals set status = case when status in ('declined', 'cancelled') then 'cancelled' else 'on' end;
alter table public.meeting_proposals alter column status set default 'on';
alter table public.meeting_proposals add constraint meeting_proposals_status_check check (status in ('on', 'cancelled'));

alter table public.meeting_proposals drop constraint meeting_proposals_not_with_yourself;
alter table public.meeting_proposals drop column proposed_to;
alter table public.meeting_proposals drop column answered_at;

-- The meetings the signed-in admin or Marketing user proposed or is invited to.
create function private.my_meetings()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id from public.meeting_proposals m
  where (select private.is_call_user())
    and (m.proposed_by = (select auth.uid())
         or exists (select 1 from public.meeting_people p where p.meeting_id = m.id and p.user_id = (select auth.uid())));
$$;

alter table public.meeting_people enable row level security;

create policy "Admins and Marketing read their meetings" on public.meeting_proposals
  for select to authenticated
  using (id in (select private.my_meetings()));
create policy "Admins and Marketing read who's in their meetings" on public.meeting_people
  for select to authenticated
  using (meeting_id in (select private.my_meetings()));

-- 3. Proposing, answering and cancelling.
create function public.propose_meeting(
  title text, note text, kind text, place text, call_link text, starts_at timestamptz, ends_at timestamptz, people uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  invited uuid[] := array(select distinct u from unnest(coalesce(people, '{}')) u where u is not null);
  new_id uuid;
  person uuid;
begin
  if not private.is_call_user() then
    raise exception 'Only admins and Marketing users can propose meetings.' using errcode = '42501';
  end if;
  if coalesce(length(btrim(title)), 0) not between 1 and 200 then
    raise exception 'Give the meeting a title.';
  end if;
  if kind is null or kind not in ('call', 'in_person') then
    raise exception 'A meeting is a call or in person.';
  end if;
  if cardinality(invited) = 0 then
    raise exception 'Invite at least one person.';
  end if;
  if cardinality(invited) > 50 then
    raise exception 'A meeting can have 50 people at most.';
  end if;
  if me = any(invited) then
    raise exception 'You''re in the meeting already: invite other people.';
  end if;
  if (select count(*) from public.profiles p
      where p.id = any(invited) and p.role in ('admin', 'marketing') and p.disabled_at is null) <> cardinality(invited) then
    raise exception 'Meetings are only with admins and Marketing users whose accounts are active.';
  end if;
  if starts_at <= now() then
    raise exception 'Propose a time that hasn''t passed yet.';
  end if;
  if ends_at <= starts_at then
    raise exception 'A meeting ends after it starts.';
  end if;
  if ends_at - starts_at > interval '1 day' then
    raise exception 'A meeting can last a day at most.';
  end if;

  insert into public.meeting_proposals (proposed_by, title, note, kind, place, call_link, starts_at, ends_at)
  values (me, btrim(title), nullif(btrim(coalesce(note, '')), ''), kind,
          case when kind = 'in_person' then nullif(btrim(coalesce(place, '')), '') end,
          case when kind = 'call' then nullif(btrim(coalesce(call_link, '')), '') end,
          starts_at, ends_at)
  returning id into new_id;

  insert into public.meeting_people (meeting_id, user_id) select new_id, u from unnest(invited) u;

  -- Everyone gets the invite, the person who proposed it too, so it's in their calendar.
  perform private.queue_meeting_email('meeting_proposed', new_id, me);
  foreach person in array invited loop
    perform private.queue_meeting_email('meeting_proposed', new_id, person);
  end loop;
  return new_id;
end;
$$;

create function public.answer_meeting(meeting_id uuid, answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.meeting_proposals;
begin
  if answer is null or answer not in ('accepted', 'declined') then
    raise exception 'Accept or decline the meeting.';
  end if;
  select * into m from public.meeting_proposals x where x.id = answer_meeting.meeting_id;
  if m.id is null or not private.is_call_user() or not exists (
    select 1 from public.meeting_people p where p.meeting_id = m.id and p.user_id = auth.uid()
  ) then
    raise exception 'You aren''t invited to this meeting.' using errcode = '42501';
  end if;
  if m.status <> 'on' then
    raise exception 'This meeting is cancelled.';
  end if;
  if m.starts_at <= now() then
    raise exception 'This meeting has started.';
  end if;

  update public.meeting_people p set answer = answer_meeting.answer, answered_at = now()
  where p.meeting_id = m.id and p.user_id = auth.uid() and p.answer is distinct from answer_meeting.answer;
  if found then
    perform private.queue_meeting_email(case when answer = 'accepted' then 'meeting_accepted' else 'meeting_declined' end,
                                        m.id, m.proposed_by);
  end if;
end;
$$;

create function public.cancel_meeting(meeting_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.meeting_proposals;
  person uuid;
begin
  select * into m from public.meeting_proposals x where x.id = cancel_meeting.meeting_id;
  if m.id is null or not private.is_call_user() or m.proposed_by is distinct from auth.uid() then
    raise exception 'Only the person who proposed a meeting can cancel it.' using errcode = '42501';
  end if;
  if m.status <> 'on' then
    raise exception 'This meeting is cancelled already.';
  end if;
  if m.ends_at <= now() then
    raise exception 'This meeting is over.';
  end if;

  update public.meeting_proposals x
  set status = 'cancelled', cancelled_by = auth.uid(), sequence = x.sequence + 1, updated_at = now()
  where x.id = m.id;
  for person in select p.user_id from public.meeting_people p where p.meeting_id = m.id loop
    perform private.queue_meeting_email('meeting_cancelled', m.id, person);
  end loop;
end;
$$;

-- The row rules call it, as the signed-in user.
revoke all on function private.my_meetings() from public, anon;
grant execute on function private.my_meetings() to authenticated;
revoke all on function public.propose_meeting(text, text, text, text, text, timestamptz, timestamptz, uuid[]) from public, anon;
revoke all on function public.answer_meeting(uuid, text) from public, anon;
revoke all on function public.cancel_meeting(uuid) from public, anon;
grant execute on function public.propose_meeting(text, text, text, text, text, timestamptz, timestamptz, uuid[]) to authenticated;
grant execute on function public.answer_meeting(uuid, text) to authenticated;
grant execute on function public.cancel_meeting(uuid) to authenticated;

-- 4. What a meeting email shows, for the person it goes to: times in their time zone (else the proposer's, else UTC),
-- how and where, and everyone in it with their answers.
create or replace function private.meeting_email_details(meeting_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with people as (
    select p.user_id, p.answer, p.answered_at,
           coalesce(nullif(btrim(coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '')), ''), u.email) as name,
           u.email
    from public.meeting_people p
    join public.profiles u on u.id = p.user_id
    where p.meeting_id = meeting_email_details.meeting_id
  )
  select jsonb_build_object(
    'meeting_id', m.id,
    'meeting_title', m.title,
    'body', m.note,
    'starts_at', m.starts_at,
    'ends_at', m.ends_at,
    'sequence', m.sequence,
    'meeting_kind', m.kind,
    'place', m.place,
    'call_link', m.call_link,
    -- Every meeting goes to calendars when it's proposed, so every cancellation comes with a calendar cancellation.
    'was_accepted', true,
    'is_proposer', meeting_email_details.recipient_id = m.proposed_by,
    'time_zone', coalesce(r.time_zone, a.time_zone, 'UTC'),
    'first_name', r.first_name,
    'proposer_name', coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email),
    'proposer_email', a.email,
    'cancelled_by', coalesce(nullif(btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), ''), c.email),
    -- The others in it, for "With": everyone invited for the proposer; the proposer and the other guests for a guest.
    'with_name', (
      select string_agg(n, ', ' order by o, n) from (
        select 0 as o, coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email) as n
        where meeting_email_details.recipient_id <> m.proposed_by
        union all
        select 1, pp.name from people pp where pp.user_id <> meeting_email_details.recipient_id
      ) w),
    -- One line each: "Sam Sample: accepted".
    'answers', (select string_agg(pp.name || ': ' || case pp.answer when 'invited' then 'no answer yet' else pp.answer end,
                                  E'\n' order by pp.name) from people pp),
    -- Who answered last, for the email telling the proposer about an answer.
    'answered_by', (select pp.name from people pp where pp.answered_at is not null order by pp.answered_at desc limit 1),
    'attendees', coalesce((select jsonb_agg(jsonb_build_object('name', pp.name, 'email', pp.email) order by pp.name)
                           from people pp where pp.email is not null), '[]'::jsonb))
  from public.meeting_proposals m
  join public.profiles a on a.id = m.proposed_by
  left join public.profiles c on c.id = m.cancelled_by
  left join public.profiles r on r.id = meeting_email_details.recipient_id
  where m.id = meeting_email_details.meeting_id;
$$;

revoke all on function private.meeting_email_details(uuid, uuid) from public, anon, authenticated;
