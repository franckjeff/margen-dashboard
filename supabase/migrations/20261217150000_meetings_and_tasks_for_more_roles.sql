-- Availability for Designers and Dealers, and tasks for Athletes.
-- Meetings: admins, Marketing, Designer and Dealer users keep free times on Availability, see each other's, and propose
-- and answer meetings with each other. Calls stay admin and Marketing only (is_call_user is unchanged).
-- Tasks: an athlete can be given a task; they read it and its project, change its status and add notes, like a Designer.

create function private.is_meeting_user() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.my_role()) in ('admin', 'marketing', 'designer', 'dealer'), false);
$$;
revoke all on function private.is_meeting_user() from public, anon;
grant execute on function private.is_meeting_user() to authenticated;

drop policy "Admins and Marketing read everyone's availability" on public.availability_blocks;
drop policy "Admins and Marketing add their own availability" on public.availability_blocks;
drop policy "Admins and Marketing change their own availability" on public.availability_blocks;
drop policy "Admins and Marketing remove their own availability" on public.availability_blocks;
create policy "Meeting users read everyone's availability" on public.availability_blocks for select to authenticated
  using ((select private.is_meeting_user()));
create policy "Meeting users add their own availability" on public.availability_blocks for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_meeting_user()));
create policy "Meeting users change their own availability" on public.availability_blocks for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_meeting_user()))
  with check (user_id = (select auth.uid()) and (select private.is_meeting_user()));
create policy "Meeting users remove their own availability" on public.availability_blocks for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_meeting_user()));

alter policy "Admins and Marketing read their meetings" on public.meeting_proposals rename to "Meeting users read their meetings";
alter policy "Admins and Marketing read who's in their meetings" on public.meeting_people rename to "Meeting users read who's in their meetings";

-- Who can be met with on Availability: active admin, Marketing, Designer and Dealer users. Only they can ask.
create function public.meeting_people()
 returns table(id uuid, first_name text, last_name text, email text, role text)
 language sql stable security definer set search_path = ''
as $$
  select p.id, p.first_name, p.last_name, p.email, p.role
  from public.profiles p
  where (select private.is_meeting_user())
    and p.disabled_at is null
    and p.role in ('admin', 'marketing', 'designer', 'dealer')
  order by lower(coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email));
$$;
revoke all on function public.meeting_people() from public, anon;
grant execute on function public.meeting_people() to authenticated;

create or replace function private.my_meetings()
 returns setof uuid language sql stable security definer set search_path to ''
as $function$
  select m.id from public.meeting_proposals m
  where (select private.is_meeting_user())
    and (m.proposed_by = (select auth.uid())
         or exists (select 1 from public.meeting_people p where p.meeting_id = m.id and p.user_id = (select auth.uid())));
$function$;

create or replace function public.set_my_availability(from_time timestamp with time zone, to_time timestamp with time zone, blocks jsonb)
 returns void language plpgsql set search_path to ''
as $function$
begin
  if not private.is_meeting_user() then
    raise exception 'Only admin, Marketing, Designer and Dealer users can set their availability.' using errcode = '42501';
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
$function$;

create or replace function public.propose_meeting(title text, note text, kind text, place text, call_link text, starts_at timestamp with time zone, ends_at timestamp with time zone, people uuid[])
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  me uuid := auth.uid();
  invited uuid[] := array(select distinct u from unnest(coalesce(people, '{}')) u where u is not null);
  new_id uuid;
  person uuid;
begin
  if not private.is_meeting_user() then
    raise exception 'Only admin, Marketing, Designer and Dealer users can propose meetings.' using errcode = '42501';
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
      where p.id = any(invited) and p.role in ('admin', 'marketing', 'designer', 'dealer') and p.disabled_at is null) <> cardinality(invited) then
    raise exception 'Meetings are only with admin, Marketing, Designer and Dealer users whose accounts are active.';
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

  perform private.queue_meeting_email('meeting_proposed', new_id, me);
  foreach person in array invited loop
    perform private.queue_meeting_email('meeting_proposed', new_id, person);
  end loop;
  return new_id;
end;
$function$;

create or replace function public.answer_meeting(meeting_id uuid, answer text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare
  m public.meeting_proposals;
begin
  if answer is null or answer not in ('accepted', 'declined') then
    raise exception 'Accept or decline the meeting.';
  end if;
  select * into m from public.meeting_proposals x where x.id = answer_meeting.meeting_id;
  if m.id is null or not private.is_meeting_user() or not exists (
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
$function$;

create or replace function public.cancel_meeting(meeting_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare
  m public.meeting_proposals;
  person uuid;
begin
  select * into m from public.meeting_proposals x where x.id = cancel_meeting.meeting_id;
  if m.id is null or not private.is_meeting_user() or m.proposed_by is distinct from auth.uid() then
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
$function$;

-- Tasks: athletes read and update the tasks given to them, like Marketing and Designer users.
alter policy "Marketing and Designer users read their tasks" on public.tasks
  using ((assignee_id = (select auth.uid())) and ((select private.my_role()) = any (array['marketing', 'designer', 'athlete'])));
alter policy "Marketing and Designer users read their tasks" on public.tasks rename to "Marketing, Designer and Athlete users read their tasks";
alter policy "Marketing and Designer users update their tasks" on public.tasks
  using ((assignee_id = (select auth.uid())) and ((select private.my_role()) = any (array['marketing', 'designer', 'athlete'])))
  with check (assignee_id = (select auth.uid()));
alter policy "Marketing and Designer users update their tasks" on public.tasks rename to "Marketing, Designer and Athlete users update their tasks";

-- Admins and Marketing can pick athletes when giving a task.
create or replace function public.project_people()
 returns table(id uuid, first_name text, last_name text, email text, role text, factory_id uuid, factory_name text)
 language sql stable security definer set search_path to ''
as $function$
  select p.id, p.first_name, p.last_name, p.email, p.role, p.factory_id, f.name
  from public.profiles p
  left join public.factories f on f.id = p.factory_id
  where p.disabled_at is null
    and ((coalesce((select private.my_role()) in ('admin', 'marketing'), false)
          and p.role in ('admin', 'marketing', 'designer', 'factory', 'athlete'))
         or ((select private.my_factory()) is not null
             and (p.role = 'admin' or (p.role = 'factory' and p.factory_id = (select private.my_factory())))))
  order by lower(coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email));
$function$;

-- A task can be given to an athlete too.
create or replace function private.check_task()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  author public.profiles;
  assignee public.profiles;
  project_factory uuid;
  mine uuid := (select private.my_factory());
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    select * into author from public.profiles p where p.id = new.created_by;
    new.created_by_name := coalesce(nullif(btrim(coalesce(author.first_name, '') || ' ' || coalesce(author.last_name, '')), ''), author.email);
    new.created_at := now();
  else
    if auth.uid() is not null and not private.is_admin()
       and not (old.project_id is not null and old.project_id in (select private.my_managed_projects()))
       and (new.title, new.description, new.due_date, new.assignee_id, new.order_id, new.project_id, new.created_by, new.created_by_name, new.created_at)
           is distinct from
           (old.title, old.description, old.due_date, old.assignee_id, old.order_id, old.project_id, old.created_by, old.created_by_name, old.created_at) then
      raise exception 'You can only change the status of your tasks.' using errcode = '42501';
    end if;
  end if;

  if mine is not null and new.order_id is not null and (tg_op = 'INSERT' or new.order_id is distinct from old.order_id)
     and not exists (select 1 from public.orders o where o.id = new.order_id and o.factory_id = mine) then
    raise exception 'A task can only be about one of your factory''s orders.' using errcode = '42501';
  end if;

  select pr.factory_id into project_factory from public.projects pr where pr.id = new.project_id;
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id or new.project_id is distinct from old.project_id) then
    select * into assignee from public.profiles p where p.id = new.assignee_id;
    if assignee.id is null or assignee.role not in ('admin', 'factory', 'marketing', 'designer', 'athlete') or assignee.disabled_at is not null then
      raise exception 'A task can only be assigned to an admin, factory, Marketing, Designer or Athlete user whose account is active.';
    end if;
    if project_factory is not null and not (assignee.role = 'admin' or (assignee.role = 'factory' and assignee.factory_id = project_factory)) then
      raise exception 'A task in a factory''s project can only be assigned to that factory''s users or to admins.';
    end if;
  end if;
  new.assignee_name := case when new.assignee_id is null then null
                            when tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id then old.assignee_name
                            else private.profile_name(new.assignee_id) end;

  new.completed_at := case when new.status <> 'done' then null
                           when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at
                           else now() end;
  new.updated_at := now();
  return new;
end;
$function$;
