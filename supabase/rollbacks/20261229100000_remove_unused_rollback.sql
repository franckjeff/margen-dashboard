-- Undoes 20261229100000_remove_unused.sql, before or after reverting its commit: the app reads none of this.
begin;
drop view public.contact_list;
alter table public.contacts
  add column billing_same_as_delivery boolean not null default true,
  add column billing_address_line1 text,
  add column billing_address_line2 text,
  add column billing_city text,
  add column billing_state text,
  add column billing_postal_code text,
  add column billing_country text;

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
    if tg_table_name = 'contacts' then
      new.billing_country := private.normalize_country(new.billing_country);
      if new.billing_country = 'United States' then new.billing_state := private.normalize_us_state(new.billing_state); end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger normalize_places on public.contacts;
create trigger normalize_places before insert or update of country, state, billing_country, billing_state on public.contacts
  for each row execute function private.normalize_places();

create function private.my_organization()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select organization_id from public.profiles
  where id = (select auth.uid()) and role = 'club' and disabled_at is null;
$$;
revoke all on function private.my_organization() from public;
grant execute on function private.my_organization() to authenticated;

create function public.take_removed_files(how_many integer)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id from private.removed_files r where r.key = r.id::text order by r.removed_at limit least(greatest(how_many, 0), 100);
$$;
revoke all on function public.take_removed_files(integer) from public, anon, authenticated;
grant execute on function public.take_removed_files(integer) to service_role;

delete from supabase_migrations.schema_migrations where version = '20261229100000';
commit;
