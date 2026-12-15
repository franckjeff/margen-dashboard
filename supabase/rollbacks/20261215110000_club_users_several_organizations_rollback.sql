-- Undo 20261215110000_club_users_several_organizations. Revert the app commit first (it asks which organization a new
-- contact is for), then run this. Club users go back to seeing only the organization set on their account.
begin;
drop policy "Club users read the items on their orders" on public.items;
create policy "Club users read the items on their orders" on public.items
  for select to authenticated
  using (exists (select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
                 where oi.item_id = items.id and o.organization_id = (select private.my_organization())));

drop policy "Club users read their organization's orders" on public.orders;
create policy "Club users read their organization's orders" on public.orders
  for select to authenticated
  using (organization_id = (select private.my_organization()));

drop policy "Club users read their organization's order items" on public.order_items;
create policy "Club users read their organization's order items" on public.order_items
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_items.order_id and o.organization_id = (select private.my_organization())));

drop policy "Club users read their organization's order prices" on public.order_prices;
create policy "Club users read their organization's order prices" on public.order_prices
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_prices.order_id and o.organization_id = (select private.my_organization())));

drop policy "Club users read their organization" on public.organizations;
create policy "Club users read their organization" on public.organizations
  for select to authenticated
  using (id = (select private.my_organization()));

drop policy "Club users change their organization's address" on public.organizations;
create policy "Club users change their organization's address" on public.organizations
  for update to authenticated
  using (id = (select private.my_organization()))
  with check (id = (select private.my_organization()));

drop policy "Club users read their organization's contact links" on public.organization_contacts;
create policy "Club users read their organization's contact links" on public.organization_contacts
  for select to authenticated
  using (organization_id = (select private.my_organization()));

drop policy "Club users choose their organization's default contact" on public.organization_contacts;
create policy "Club users choose their organization's default contact" on public.organization_contacts
  for update to authenticated
  using (organization_id = (select private.my_organization()))
  with check (organization_id = (select private.my_organization()));

drop policy "Club users unlink their organization's contacts" on public.organization_contacts;
create policy "Club users unlink their organization's contacts" on public.organization_contacts
  for delete to authenticated
  using (organization_id = (select private.my_organization()));

create or replace function private.is_my_contact(contact uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.factory_contacts fc where fc.contact_id = contact and fc.factory_id = private.my_factory())
      or exists (select 1 from public.organization_contacts oc where oc.contact_id = contact and oc.organization_id = private.my_organization());
$$;

drop function public.add_my_contact(text, text, text, uuid);
create function public.add_my_contact(first_name text, last_name text, email text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  f uuid := private.my_factory();
  o uuid := private.my_organization();
  made uuid;
begin
  if f is null and o is null then
    raise exception 'Only factory and club accounts linked to a factory or organization can add contacts here.' using errcode = '42501';
  end if;
  if coalesce(btrim(first_name), '') = '' or coalesce(btrim(last_name), '') = '' then
    raise exception 'The contact needs a first and last name.';
  end if;
  insert into public.contacts (first_name, last_name, email)
  values (btrim(first_name), btrim(last_name), nullif(lower(btrim(email)), ''))
  returning id into made;
  if f is not null then
    insert into public.factory_contacts (factory_id, contact_id) values (f, made);
  else
    insert into public.organization_contacts (organization_id, contact_id) values (o, made);
  end if;
  return made;
end;
$$;
revoke all on function public.add_my_contact(text, text, text) from public, anon;
grant execute on function public.add_my_contact(text, text, text) to authenticated;

drop function private.my_organizations();
delete from supabase_migrations.schema_migrations where version = '20261215110000';
commit;
