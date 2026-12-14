-- Availability and meetings for Marketing users, as for admins: they keep their free times, see everyone's (admins'
-- and other Marketing users'), and propose, answer and cancel meetings with any active admin or Marketing user.
-- private.is_call_user() is true for an active admin or Marketing user.

-- Free times.
drop policy "Admins read everyone's availability" on public.availability_blocks;
drop policy "Admins add their own availability" on public.availability_blocks;
drop policy "Admins change their own availability" on public.availability_blocks;
drop policy "Admins remove their own availability" on public.availability_blocks;

create policy "Admins and Marketing read everyone's availability" on public.availability_blocks
  for select to authenticated
  using ((select private.is_call_user()));
create policy "Admins and Marketing add their own availability" on public.availability_blocks
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select private.is_call_user()));
create policy "Admins and Marketing change their own availability" on public.availability_blocks
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_call_user()))
  with check (user_id = (select auth.uid()) and (select private.is_call_user()));
create policy "Admins and Marketing remove their own availability" on public.availability_blocks
  for delete to authenticated
  using (user_id = (select auth.uid()) and (select private.is_call_user()));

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

-- Meetings.
drop policy "Admins propose meetings" on public.meeting_proposals;
drop policy "Admins read their meetings" on public.meeting_proposals;
drop policy "Admins answer or cancel their meetings" on public.meeting_proposals;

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

-- As before, but a meeting can be proposed to any active admin or Marketing user.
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
