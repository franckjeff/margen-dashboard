-- Who's online: the app notes "still here" about once a minute while it's open (note_presence), and admins see on
-- the Users list who used the app in the last few minutes, or when each person was last seen. Kept apart from
-- profiles so only admins read it, and so a View as tab (read only) never counts as the person being there.
create table public.user_presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
alter table public.user_presence enable row level security;
revoke all on table public.user_presence from anon, authenticated;
grant select on table public.user_presence to authenticated;
create policy "Admins see when people were last seen" on public.user_presence
  for select to authenticated
  using ((select private.is_admin()));
-- Like every table, read only in a View as tab (the app doesn't note presence there anyway).
create trigger read_only_while_viewing_as before insert or update or delete on public.user_presence
  for each statement execute function private.refuse_while_viewing_as();

-- The signed-in user is here now. At most one write a minute per person; nothing while viewing as someone else.
create function public.note_presence()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.user_presence (user_id, last_seen_at)
  select p.id, now() from public.profiles p
  where p.id = (select auth.uid()) and p.disabled_at is null and not private.viewing_as()
  on conflict (user_id) do update set last_seen_at = excluded.last_seen_at
    where public.user_presence.last_seen_at < now() - interval '50 seconds';
$$;
revoke all on function public.note_presence() from public, anon;
grant execute on function public.note_presence() to authenticated;
