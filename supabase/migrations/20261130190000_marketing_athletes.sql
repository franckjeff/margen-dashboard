-- Marketing accounts work on the Athletes page: they see every athlete, add and edit athletes, and read and add notes
-- about them (which email the admins, like an admin's athlete note). They don't delete athletes, and delete only
-- their own notes. Nothing else opens to them.
--
-- To undo: supabase/rollbacks/20261130190000_marketing_athletes_rollback.sql.

-- True for a signed-in Marketing account that isn't disabled.
create function private.is_marketing() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'marketing' and disabled_at is null
  );
$$;
revoke all on function private.is_marketing() from public, anon;
grant execute on function private.is_marketing() to authenticated;

create policy "Marketing users read athletes" on public.athletes
  for select to authenticated using ((select private.is_marketing()));
create policy "Marketing users add athletes" on public.athletes
  for insert to authenticated with check ((select private.is_marketing()));
create policy "Marketing users edit athletes" on public.athletes
  for update to authenticated using ((select private.is_marketing())) with check ((select private.is_marketing()));

create policy "Marketing users read athlete notes" on public.notes
  for select to authenticated using (athlete_id is not null and not admins_only and (select private.is_marketing()));
create policy "Marketing users add athlete notes" on public.notes
  for insert to authenticated
  with check (created_by = (select auth.uid()) and athlete_id is not null and not admins_only and (select private.is_marketing()));
create policy "Marketing users delete their own athlete notes" on public.notes
  for delete to authenticated
  using (created_by = (select auth.uid()) and athlete_id is not null and (select private.is_marketing()));
