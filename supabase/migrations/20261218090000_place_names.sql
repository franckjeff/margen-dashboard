-- Countries and US states always in full: "USA" is written United States, "HI" is written Hawaii, on contacts (and
-- their billing address), organizations, factories, leads, events and order deliveries, whatever is typed or imported
-- (leads from the website included). The app offers the same names (src/lib/places.ts); keep the two in step.
-- Values that aren't a known country or US state are kept as typed.

create function private.normalize_country(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when value is null or btrim(value) = '' then value
    when lower(btrim(value)) in ('usa', 'us', 'u.s.', 'u.s.a.', 'united states', 'united states of america', 'america') then 'United States'
    when lower(btrim(value)) in ('france', 'fr') then 'France'
    when lower(btrim(value)) in ('china', 'cn', 'prc') then 'China'
    when lower(btrim(value)) in ('french polynesia', 'pf', 'polynésie française', 'polynesie francaise') then 'French Polynesia'
    when lower(btrim(value)) in ('hong kong', 'hk') then 'Hong Kong'
    else btrim(value)
  end;
$$;

create function private.normalize_us_state(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (select s.name
     from (values
       ('AL', 'Alabama'), ('AK', 'Alaska'), ('AZ', 'Arizona'), ('AR', 'Arkansas'), ('CA', 'California'),
       ('CO', 'Colorado'), ('CT', 'Connecticut'), ('DE', 'Delaware'), ('DC', 'District of Columbia'),
       ('FL', 'Florida'), ('GA', 'Georgia'), ('HI', 'Hawaii'), ('ID', 'Idaho'), ('IL', 'Illinois'),
       ('IN', 'Indiana'), ('IA', 'Iowa'), ('KS', 'Kansas'), ('KY', 'Kentucky'), ('LA', 'Louisiana'),
       ('ME', 'Maine'), ('MD', 'Maryland'), ('MA', 'Massachusetts'), ('MI', 'Michigan'), ('MN', 'Minnesota'),
       ('MS', 'Mississippi'), ('MO', 'Missouri'), ('MT', 'Montana'), ('NE', 'Nebraska'), ('NV', 'Nevada'),
       ('NH', 'New Hampshire'), ('NJ', 'New Jersey'), ('NM', 'New Mexico'), ('NY', 'New York'),
       ('NC', 'North Carolina'), ('ND', 'North Dakota'), ('OH', 'Ohio'), ('OK', 'Oklahoma'), ('OR', 'Oregon'),
       ('PA', 'Pennsylvania'), ('RI', 'Rhode Island'), ('SC', 'South Carolina'), ('SD', 'South Dakota'),
       ('TN', 'Tennessee'), ('TX', 'Texas'), ('UT', 'Utah'), ('VT', 'Vermont'), ('VA', 'Virginia'),
       ('WA', 'Washington'), ('WV', 'West Virginia'), ('WI', 'Wisconsin'), ('WY', 'Wyoming'),
       ('HAWAI''I', 'Hawaii'), ('HAWAI', 'Hawaii')
     ) s(code, name)
     where upper(btrim(value)) in (s.code, upper(s.name))
     limit 1),
    nullif(btrim(value), ''),
    value
  );
$$;

-- Before a row is saved: its country in full, and a US state in full.
create function private.normalize_places()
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

create trigger normalize_places before insert or update of country, state, billing_country, billing_state on public.contacts
  for each row execute function private.normalize_places();
create trigger normalize_places before insert or update of country, state on public.organizations
  for each row execute function private.normalize_places();
create trigger normalize_places before insert or update of country, state on public.factories
  for each row execute function private.normalize_places();
create trigger normalize_places before insert or update of country, state on public.leads
  for each row execute function private.normalize_places();
create trigger normalize_places before insert or update of country, state on public.events
  for each row execute function private.normalize_places();
create trigger normalize_places before insert or update of delivery_country, delivery_state on public.orders
  for each row execute function private.normalize_places();

-- The rows saved before: rewritten through the triggers above, only where a name changes.
update public.contacts set country = country
  where country is distinct from private.normalize_country(country)
     or billing_country is distinct from private.normalize_country(billing_country)
     or (private.normalize_country(country) = 'United States' and state is distinct from private.normalize_us_state(state))
     or (private.normalize_country(billing_country) = 'United States' and billing_state is distinct from private.normalize_us_state(billing_state));
update public.organizations set country = country
  where country is distinct from private.normalize_country(country)
     or (private.normalize_country(country) = 'United States' and state is distinct from private.normalize_us_state(state));
update public.factories set country = country
  where country is distinct from private.normalize_country(country)
     or (private.normalize_country(country) = 'United States' and state is distinct from private.normalize_us_state(state));
update public.leads set country = country
  where country is distinct from private.normalize_country(country)
     or (private.normalize_country(country) = 'United States' and state is distinct from private.normalize_us_state(state));
update public.events set country = country
  where country is distinct from private.normalize_country(country)
     or (private.normalize_country(country) = 'United States' and state is distinct from private.normalize_us_state(state));
update public.orders set delivery_country = delivery_country
  where delivery_country is distinct from private.normalize_country(delivery_country)
     or (private.normalize_country(delivery_country) = 'United States' and delivery_state is distinct from private.normalize_us_state(delivery_state));
