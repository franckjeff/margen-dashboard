-- An order's delivery details come from its organization's "Orders ship to" on their own, so nobody chooses them
-- again on the order:
--   - when an order gets an organization and has no delivery details yet, its organization's ships-to address (its
--     own address, or the chosen person's) is copied onto the order, and the order is marked as following it
--     (orders.delivery_from_organization);
--   - while it's Received, an order that follows it changes with it when the organization's address or choice
--     changes; from Ready for prod on, the order keeps what it has, so the factory ships where it was told;
--   - choosing another address for the order, or typing one, stops it following (the app sets the flag);
--   - orders not yet Ready for prod and without delivery details get their organization's address now.
--
-- To undo it: supabase/rollbacks/20261214190000_order_delivery_from_organization_rollback.sql, after reverting the
-- app commit.

alter table public.orders add column delivery_from_organization boolean not null default false;

-- The address an organization's orders ship to, as delivery details; null when it isn't complete (recipient, phone,
-- address line 1, city and country).
create function private.organization_delivery(org uuid)
returns table (name text, phone text, line1 text, line2 text, city text, state text, postal_code text, country text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.name, r.phone, r.line1, r.line2, r.city, r.state, r.postal_code, r.country
  from public.organizations o
  cross join lateral (
    select
      case when o.ship_to_contact_id is null then o.recipient_name else btrim(c.first_name || ' ' || c.last_name) end as name,
      case when o.ship_to_contact_id is null then o.recipient_phone else c.phone end as phone,
      case when o.ship_to_contact_id is null then o.address_line1 else c.address_line1 end as line1,
      case when o.ship_to_contact_id is null then o.address_line2 else c.address_line2 end as line2,
      case when o.ship_to_contact_id is null then o.city else c.city end as city,
      case when o.ship_to_contact_id is null then o.state else c.state end as state,
      case when o.ship_to_contact_id is null then o.postal_code else c.postal_code end as postal_code,
      case when o.ship_to_contact_id is null then o.country else c.country end as country
    from (select 1) one
    left join public.contacts c on c.id = o.ship_to_contact_id
  ) r
  where o.id = org
    and coalesce(btrim(r.name), '') <> '' and coalesce(btrim(r.phone), '') <> ''
    and coalesce(btrim(r.line1), '') <> '' and coalesce(btrim(r.city), '') <> '' and coalesce(btrim(r.country), '') <> '';
$$;

-- An order given an organization, with no delivery details yet, takes its organization's. Named to run before the
-- other order triggers, so Ready for prod sees the details.
create function private.fill_order_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
begin
  if new.organization_id is null or coalesce(new.production_status, '') = 'shipped' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.organization_id is not distinct from old.organization_id then
    return new;
  end if;
  if coalesce(new.delivery_name, new.delivery_phone, new.delivery_address_line1, new.delivery_address_line2,
              new.delivery_city, new.delivery_state, new.delivery_postal_code, new.delivery_country) is not null then
    return new;
  end if;
  select * into d from private.organization_delivery(new.organization_id);
  if found then
    new.delivery_name := d.name;
    new.delivery_phone := d.phone;
    new.delivery_address_line1 := d.line1;
    new.delivery_address_line2 := d.line2;
    new.delivery_city := d.city;
    new.delivery_state := d.state;
    new.delivery_postal_code := d.postal_code;
    new.delivery_country := d.country;
    new.delivery_from_organization := true;
  end if;
  return new;
end;
$$;
create trigger orders_a_fill_delivery
  before insert or update of organization_id on public.orders
  for each row execute function private.fill_order_delivery();

-- Received orders that follow their organization's address change with it.
create function private.follow_organization_delivery(org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
begin
  select * into d from private.organization_delivery(org);
  if not found then
    return;
  end if;
  update public.orders o set
    delivery_name = d.name, delivery_phone = d.phone,
    delivery_address_line1 = d.line1, delivery_address_line2 = d.line2,
    delivery_city = d.city, delivery_state = d.state, delivery_postal_code = d.postal_code, delivery_country = d.country
  where o.organization_id = org
    and o.delivery_from_organization
    and o.order_status = 'received'
    and coalesce(o.production_status, '') <> 'shipped'
    and (o.delivery_name, o.delivery_phone, o.delivery_address_line1, o.delivery_address_line2, o.delivery_city,
         o.delivery_state, o.delivery_postal_code, o.delivery_country)
        is distinct from (d.name, d.phone, d.line1, d.line2, d.city, d.state, d.postal_code, d.country);
end;
$$;

create function private.organization_delivery_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.follow_organization_delivery(new.id);
  return null;
end;
$$;
create trigger organizations_delivery_changed
  after update of ship_to_contact_id, recipient_name, recipient_phone, address_line1, address_line2, city, state, postal_code, country
  on public.organizations
  for each row execute function private.organization_delivery_changed();

-- A person's address changing moves the orders of the organizations shipping to them.
create function private.contact_delivery_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
begin
  for org in select o.id from public.organizations o where o.ship_to_contact_id = new.id loop
    perform private.follow_organization_delivery(org);
  end loop;
  return null;
end;
$$;
create trigger contacts_delivery_changed
  after update of first_name, last_name, phone, address_line1, address_line2, city, state, postal_code, country
  on public.contacts
  for each row execute function private.contact_delivery_changed();

-- Orders not yet Ready for prod, without delivery details, get their organization's address now.
update public.orders o set
  delivery_name = d.name, delivery_phone = d.phone,
  delivery_address_line1 = d.line1, delivery_address_line2 = d.line2,
  delivery_city = d.city, delivery_state = d.state, delivery_postal_code = d.postal_code, delivery_country = d.country,
  delivery_from_organization = true
from public.organizations org
cross join lateral private.organization_delivery(org.id) d
where o.organization_id = org.id
  and o.order_status = 'received'
  and coalesce(o.production_status, '') <> 'shipped'
  and coalesce(o.delivery_name, o.delivery_phone, o.delivery_address_line1, o.delivery_address_line2,
               o.delivery_city, o.delivery_state, o.delivery_postal_code, o.delivery_country) is null;
