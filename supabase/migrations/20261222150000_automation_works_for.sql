-- An automation account (Admin Automation, Marketing Automation) can work for a real account: its person. For now
-- this shares one Scrapbook between them: the automation account opens and writes its person's Scrapbook, so the
-- two always read the same page. Admins set the link on the Users page.

alter table public.profiles add column works_for uuid references public.profiles(id) on delete set null;
comment on column public.profiles.works_for is
  'For an automation account: the real account it works for. It shares that account''s Scrapbook.';
-- Admins change it on the Users page ("Admins can change roles" lets only admins update).
grant update (works_for) on public.profiles to authenticated;

-- Only an automation account works for someone, and only for an active, real account (not itself, not another
-- automation account). An account that others work for can't become an automation account itself. An account that
-- stops being an automation account stops working for anyone.
create function private.check_works_for()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  person public.profiles;
begin
  if not new.automation then
    new.works_for := null;
  end if;
  if new.works_for is not null and (tg_op = 'INSERT' or new.works_for is distinct from old.works_for) then
    select * into person from public.profiles p where p.id = new.works_for;
    if person.id is null or person.id = new.id or person.automation or person.disabled_at is not null then
      raise exception 'An automation account can only work for an active account that isn''t an automation account.';
    end if;
  end if;
  if new.automation and (tg_op = 'INSERT' or not old.automation)
     and exists (select 1 from public.profiles p where p.works_for = new.id) then
    raise exception 'Automation accounts work for this account, so it can''t be an automation account itself.';
  end if;
  return new;
end;
$$;
revoke all on function private.check_works_for() from public, anon, authenticated;
create trigger profiles_check_works_for
  before insert or update of works_for, automation on public.profiles
  for each row execute function private.check_works_for();

-- Whose Scrapbook the signed-in account uses: its person's, for a linked automation account; otherwise its own.
create function private.scrapbook_owner()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.works_for from public.profiles p where p.id = (select auth.uid()) and p.automation),
    (select auth.uid()));
$$;
revoke all on function private.scrapbook_owner() from public, anon;
grant execute on function private.scrapbook_owner() to authenticated;

-- Each account reads and writes only the Scrapbook it uses: its own, or its person's. Nobody else's, admins included.
drop policy "Users manage their own scrapbook" on public.scrapbooks;
create policy "Users manage the scrapbook they use" on public.scrapbooks
  for all to authenticated
  using (user_id = (select private.scrapbook_owner()))
  with check (user_id = (select private.scrapbook_owner()));

-- Saves the Scrapbook the signed-in account uses, and returns it as saved.
create function public.save_scrapbook(body text)
returns table (body text, updated_at timestamptz)
language sql
set search_path = ''
as $$
  insert into public.scrapbooks as s (user_id, body, updated_at)
  values ((select private.scrapbook_owner()), save_scrapbook.body, now())
  on conflict (user_id) do update set body = excluded.body, updated_at = excluded.updated_at
  returning s.body, s.updated_at;
$$;
revoke execute on function public.save_scrapbook(text) from public, anon;
grant execute on function public.save_scrapbook(text) to authenticated;
