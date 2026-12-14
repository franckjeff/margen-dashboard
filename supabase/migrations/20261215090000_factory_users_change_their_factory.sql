-- Factory users change their own factory's details: its description and address (recipient, phone, address and
-- country). Its name stays with admins, as an organization's does with its club users.
create policy "Factory users change their factory" on public.factories
  for update to authenticated
  using (id = (select private.my_factory()))
  with check (id = (select private.my_factory()));

create function private.limit_factory_user_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.is_admin()) or auth.uid() is null then
    return new;
  end if;
  if new.name is distinct from old.name or new.created_at is distinct from old.created_at or new.id is distinct from old.id then
    raise exception 'You can change your factory''s description and address. Ask MARGEN to change its name.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger limit_factory_user_changes
  before update on public.factories
  for each row execute function private.limit_factory_user_changes();
