-- Where an organization's orders ship, and a shipped order's address kept for good:
--   - an organization chooses where its orders ship: its own address, or the address of one of its people
--     (organizations.ship_to_contact_id; null means its own address). Admins and the organization's club users set it;
--     the person must be one of the organization's people and have an address;
--   - club users change their organization's address (recipient, phone and address) and where its orders ship, and
--     nothing else about it;
--   - once an order has shipped, its delivery details can't change, so it always says where it went.
--
-- To undo it: supabase/rollbacks/20261214180000_organization_ships_to_rollback.sql, after reverting the app commit.

alter table public.organizations
  add column ship_to_contact_id uuid references public.contacts (id) on delete set null;
create index organizations_ship_to_contact_id_idx on public.organizations (ship_to_contact_id);

-- The person orders ship to must be one of the organization's people, with an address.
create function private.check_ship_to_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.ship_to_contact_id is not null and new.ship_to_contact_id is distinct from old.ship_to_contact_id then
    if not exists (select 1 from public.organization_contacts oc
                   where oc.organization_id = new.id and oc.contact_id = new.ship_to_contact_id) then
      raise exception 'Orders can only ship to one of the organization''s people.' using errcode = '23514';
    end if;
    if not exists (select 1 from public.contacts c
                   where c.id = new.ship_to_contact_id
                     and coalesce(btrim(c.address_line1), '') <> ''
                     and coalesce(btrim(c.city), '') <> ''
                     and coalesce(btrim(c.country), '') <> '') then
      raise exception 'That person has no address yet (address line 1, city and country).' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger check_ship_to_contact
  before insert or update of ship_to_contact_id on public.organizations
  for each row execute function private.check_ship_to_contact();

-- Removing a person from the organization stops its orders shipping to them.
create function private.clear_ship_to_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.organizations set ship_to_contact_id = null
  where id = old.organization_id and ship_to_contact_id = old.contact_id;
  return old;
end;
$$;
create trigger clear_ship_to_contact
  after delete on public.organization_contacts
  for each row execute function private.clear_ship_to_contact();

-- Club users change their own organization's address and where its orders ship.
create policy "Club users change their organization's address" on public.organizations
  for update to authenticated
  using (id = (select private.my_organization()))
  with check (id = (select private.my_organization()));

-- ...and nothing else about it.
create function private.limit_club_organization_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.is_admin()) or auth.uid() is null then
    return new;
  end if;
  if new.name is distinct from old.name
     or new.onedrive_path is distinct from old.onedrive_path
     or new.created_at is distinct from old.created_at
     or new.id is distinct from old.id then
    raise exception 'You can only change your organization''s address and where its orders ship.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger limit_club_organization_changes
  before update on public.organizations
  for each row execute function private.limit_club_organization_changes();

-- A shipped order's delivery details stay as they were when it shipped.
create function private.keep_shipped_delivery()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.production_status = 'shipped' and (
       new.delivery_name is distinct from old.delivery_name
    or new.delivery_phone is distinct from old.delivery_phone
    or new.delivery_address_line1 is distinct from old.delivery_address_line1
    or new.delivery_address_line2 is distinct from old.delivery_address_line2
    or new.delivery_city is distinct from old.delivery_city
    or new.delivery_state is distinct from old.delivery_state
    or new.delivery_postal_code is distinct from old.delivery_postal_code
    or new.delivery_country is distinct from old.delivery_country
    or new.delivery_note is distinct from old.delivery_note
  ) then
    raise exception 'Order % has shipped, so its delivery details stay as they were when it shipped.', old.margen_order_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger keep_shipped_delivery
  before update on public.orders
  for each row execute function private.keep_shipped_delivery();
