-- Removes what the app no longer uses: two functions, and the contacts' billing address, which nothing asks for or shows.
-- Every contact's is empty; this stops, changing nothing, if one isn't.
do $$
begin
  if exists (
    select 1 from public.contacts
    where not billing_same_as_delivery
       or num_nonnulls(billing_address_line1, billing_address_line2, billing_city, billing_state, billing_postal_code, billing_country) > 0
  ) then
    raise exception 'A contact has a billing address: nothing was removed.';
  end if;
end $$;

-- Nothing calls these: take_removed_file_keys replaced take_removed_files, and no access rule reads my_organization.
drop function private.my_organization();
drop function public.take_removed_files(integer);

-- The trigger that writes places in full names the billing columns, and the Contacts list's view holds every column:
-- both are made again without them, otherwise as they were.
create or replace function private.normalize_places()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'orders' then
    new.delivery_country := private.normalize_country(new.delivery_country);
    if new.delivery_country = 'United States' then new.delivery_state := private.normalize_us_state(new.delivery_state); end if;
  else
    new.country := private.normalize_country(new.country);
    if new.country = 'United States' then new.state := private.normalize_us_state(new.state); end if;
  end if;
  return new;
end;
$$;

drop trigger normalize_places on public.contacts;
create trigger normalize_places before insert or update of country, state on public.contacts
  for each row execute function private.normalize_places();

drop view public.contact_list;
alter table public.contacts
  drop column billing_same_as_delivery,
  drop column billing_address_line1,
  drop column billing_address_line2,
  drop column billing_city,
  drop column billing_state,
  drop column billing_postal_code,
  drop column billing_country;

create view public.contact_list with (security_invoker = true) as
select
  c.*,
  exists (select 1 from public.organization_contacts l where l.contact_id = c.id) as has_organization,
  exists (select 1 from public.factory_contacts l where l.contact_id = c.id) as has_factory,
  exists (select 1 from public.athletes a where a.contact_id = c.id) as is_athlete,
  (c.first_name collate public.natural_sort) as sort_first_name,
  (c.last_name collate public.natural_sort) as sort_last_name,
  (c.email collate public.natural_sort) as sort_email,
  (nullif(btrim(c.country), '') collate public.natural_sort) as sort_country,
  (nullif(concat_ws(', ', nullif(btrim(c.country), ''), nullif(btrim(c.state), ''), nullif(btrim(c.city), '')), '') collate public.natural_sort) as sort_location,
  (nullif(concat_ws(', ',
     case when exists (select 1 from public.athletes a where a.contact_id = c.id) then 'Athlete' end,
     (select string_agg(o.name, ', ' order by o.name) from public.organization_contacts l join public.organizations o on o.id = l.organization_id where l.contact_id = c.id),
     (select string_agg(f.name, ', ' order by f.name) from public.factory_contacts l join public.factories f on f.id = l.factory_id where l.contact_id = c.id)), '')
   collate public.natural_sort) as sort_linked,
  lower(concat_ws(' ', c.first_name, c.last_name, c.email, c.phone, c.address_line1, c.address_line2, c.city, c.postal_code, c.state, c.country,
    (select string_agg(o.name, ' ') from public.organization_contacts l join public.organizations o on o.id = l.organization_id where l.contact_id = c.id),
    (select string_agg(f.name, ' ') from public.factory_contacts l join public.factories f on f.id = l.factory_id where l.contact_id = c.id))) as search_text
from public.contacts c;
revoke all on public.contact_list from anon;
grant select on public.contact_list to authenticated;
