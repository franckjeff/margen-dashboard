-- Availability: when each admin is free over the next few weeks, so two people can find a time that works for both.
--
-- Each admin marks their free times on a week grid (Availability page). Admins see everyone's free times,
-- and the page shows the times that overlap. Only admins use it; each one changes only their own times.
-- Times are stored as moments (timestamptz), so people in different time zones line up.
--
-- To undo all of it: supabase/rollbacks/20261128100000_availability_rollback.sql.

create table public.availability_blocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint availability_blocks_ends_after_start check (ends_at > starts_at)
);

create index availability_blocks_user_id_idx on public.availability_blocks (user_id, starts_at);

alter table public.availability_blocks enable row level security;

create policy "Admins read everyone's availability" on public.availability_blocks
  for select to authenticated using ((select private.is_admin()));

create policy "Admins add their own availability" on public.availability_blocks
  for insert to authenticated with check (user_id = (select auth.uid()) and (select private.is_admin()));

create policy "Admins change their own availability" on public.availability_blocks
  for update to authenticated
  using (user_id = (select auth.uid()) and (select private.is_admin()))
  with check (user_id = (select auth.uid()) and (select private.is_admin()));

create policy "Admins remove their own availability" on public.availability_blocks
  for delete to authenticated using (user_id = (select auth.uid()) and (select private.is_admin()));

-- Replaces the signed-in admin's free times between from_time and to_time (one week of the grid) with
-- blocks, a JSON array of {"starts_at", "ends_at"}, in one go. Runs with the caller's rights, so the access
-- rules above apply. Also forgets their free times that ended more than 30 days ago.
create function public.set_my_availability(from_time timestamptz, to_time timestamptz, blocks jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Only admins can set their availability.' using errcode = '42501';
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
