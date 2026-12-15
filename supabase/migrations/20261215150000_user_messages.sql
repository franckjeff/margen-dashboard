-- A message for one person: an admin writes it from the Users list, and it shows in a blue bar at the top of every
-- page for that person until they click Got it (read_at) or its Show until date passes. One message per person: a
-- new one replaces the old. People read only their own; only admins write them; marking it read goes through
-- read_my_message, which only sets read_at (and does nothing in a View as tab, which is read only).
create table public.user_messages (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 500),
  show_until date,
  created_by uuid references public.profiles (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table public.user_messages enable row level security;
revoke all on table public.user_messages from anon, authenticated;
grant select, insert, update, delete on table public.user_messages to authenticated;
create policy "People read their own message, admins all" on public.user_messages
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "Admins write messages" on public.user_messages
  for insert to authenticated
  with check ((select private.is_admin()));
create policy "Admins change messages" on public.user_messages
  for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins remove messages" on public.user_messages
  for delete to authenticated
  using ((select private.is_admin()));
create trigger read_only_while_viewing_as before insert or update or delete on public.user_messages
  for each statement execute function private.refuse_while_viewing_as();

-- Who wrote it and when, set here so nobody can put another name on it. A new message starts unread.
create function private.stamp_user_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.body is distinct from old.body or new.show_until is distinct from old.show_until then
    new.created_by := auth.uid();
    new.created_by_name := (select coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email)
                            from public.profiles p where p.id = auth.uid());
    new.created_at := now();
    new.read_at := null;
  end if;
  return new;
end;
$$;
create trigger stamp_user_message before insert or update on public.user_messages
  for each row execute function private.stamp_user_message();

-- Got it: the signed-in person marks their own message read.
create function public.read_my_message()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.user_messages set read_at = now()
  where user_id = (select auth.uid()) and read_at is null and not private.viewing_as();
$$;
revoke all on function public.read_my_message() from public, anon;
grant execute on function public.read_my_message() to authenticated;
