-- Athlete accounts see and edit their own athlete page. An admin links each Athlete account to its athlete on the
-- Users page (profiles.athlete_id), as Factory and Client accounts are linked to their factory or organization.
-- An Athlete account sees its athlete's details only: no notes, no other athletes, nothing else. It can't add or
-- delete athletes.
--
-- To undo: supabase/rollbacks/20261130200000_athlete_accounts_rollback.sql.

alter table public.profiles add column athlete_id uuid references public.athletes(id) on delete set null;

create index profiles_athlete_id_idx on public.profiles (athlete_id);

-- The "Admins can change roles" policy still limits which rows can be updated to admins.
grant update (athlete_id) on public.profiles to authenticated;

-- The signed-in user's athlete, or null unless they have the athlete role, are linked to one and aren't disabled.
create function private.my_athlete() returns uuid
language sql stable security definer set search_path = '' as $$
  select athlete_id from public.profiles
  where id = (select auth.uid()) and role = 'athlete' and disabled_at is null;
$$;
revoke all on function private.my_athlete() from public, anon;
grant execute on function private.my_athlete() to authenticated;

create policy "Athlete users read their athlete" on public.athletes
  for select to authenticated using (id = (select private.my_athlete()));
create policy "Athlete users edit their athlete" on public.athletes
  for update to authenticated using (id = (select private.my_athlete())) with check (id = (select private.my_athlete()));
