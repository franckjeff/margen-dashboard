-- The Contacts list, searched, filtered and sorted by the database and loaded 100 at a time, like the order lists, so
-- it stays quick with thousands of contacts. It starts empty until a country, state, link or search is chosen.
-- contact_list: each contact with what the list filters and sorts by. Security invoker, so each person sees only the
-- contacts the access rules give them.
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

-- The countries, and states within them, that the contacts you can see have, with how many, for the list's filters.
create function public.contact_places()
returns table (country text, state text, contacts bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select nullif(btrim(c.country), ''), nullif(btrim(c.state), ''), count(*)
  from public.contacts c
  group by 1, 2
  order by 1 nulls last, 2 nulls last;
$$;
revoke all on function public.contact_places() from public, anon;
grant execute on function public.contact_places() to authenticated;

create index contacts_country_state_idx on public.contacts (country, state);
