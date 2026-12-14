-- People, not records: a user can be linked to their contact ("this account is this person"), a factory has an
-- address, and a factory is added with its main person in one step.
--
-- 1. profiles.contact_id: the contact a user is. A factory user's contact must be one of their factory's contacts, a
--    club user's one of their organization's, an athlete user's their athlete's contact; other users can be any
--    contact. Changing a user's access (role, factory, organization or athlete) so the contact no longer fits unlinks
--    it rather than refusing the change. Existing users are linked where exactly one fitting contact shares their email
--    (athlete users to their athlete's contact).
-- 2. Factories get an address, like an organization's: a recipient and phone are needed once there's an address.
-- 3. add_factory_person and add_factory: add a person to a factory (linking an existing contact with that email
--    rather than making a duplicate), and add a factory with its address and first person at once. Run as the user, so
--    only admins can (the tables' rules decide).
--
-- To undo it: supabase/rollbacks/20261214150000_user_contacts_and_factory_address_rollback.sql.

-- 1. A user's contact.
alter table public.profiles add column contact_id uuid references public.contacts (id) on delete set null;
create unique index profiles_contact_id_key on public.profiles (contact_id) where contact_id is not null;
-- Like a user's access, only admins change it (the profiles rules); signed-in users may name the column.
grant update (contact_id) on public.profiles to authenticated;

create function private.contact_fits_user(role text, factory_id uuid, organization_id uuid, athlete_id uuid, contact_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case contact_fits_user.role
    when 'factory' then exists (select 1 from public.factory_contacts fc
                                where fc.factory_id = contact_fits_user.factory_id and fc.contact_id = contact_fits_user.contact_id)
    when 'club' then exists (select 1 from public.organization_contacts oc
                             where oc.organization_id = contact_fits_user.organization_id and oc.contact_id = contact_fits_user.contact_id)
    when 'athlete' then exists (select 1 from public.athletes a
                                where a.id = contact_fits_user.athlete_id and a.contact_id = contact_fits_user.contact_id)
    else true
  end;
$$;

create function private.check_user_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.contact_id is null then
    return new;
  end if;
  if private.contact_fits_user(new.role, new.factory_id, new.organization_id, new.athlete_id, new.contact_id) then
    return new;
  end if;
  -- Linking someone who doesn't belong: refused. The account's access changing: the link goes.
  if tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id then
    raise exception 'That person isn''t a contact of this account''s factory, organization or athlete.' using errcode = '23514';
  end if;
  new.contact_id := null;
  return new;
end;
$$;

create trigger profiles_check_contact
  before insert or update of contact_id, role, factory_id, organization_id, athlete_id on public.profiles
  for each row execute function private.check_user_contact();

revoke all on function private.contact_fits_user(text, uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.check_user_contact() from public, anon, authenticated;

-- Existing users: athlete users to their athlete's contact, then others to the one fitting contact with their email.
update public.profiles p set contact_id = a.contact_id
from public.athletes a
where p.role = 'athlete' and p.athlete_id = a.id and a.contact_id is not null and p.contact_id is null
  and not exists (select 1 from public.profiles q where q.contact_id = a.contact_id);

with candidates as (
  select p.id as profile_id, c.id as contact_id
  from public.profiles p
  join public.contacts c on lower(btrim(c.email)) = lower(btrim(p.email))
  where p.contact_id is null and coalesce(btrim(p.email), '') <> ''
    and private.contact_fits_user(p.role, p.factory_id, p.organization_id, p.athlete_id, c.id)
    and not exists (select 1 from public.profiles q where q.contact_id = c.id)
), single as (
  select c.profile_id, c.contact_id from candidates c
  where (select count(*) from candidates x where x.profile_id = c.profile_id) = 1
    and (select count(*) from candidates x where x.contact_id = c.contact_id) = 1
)
update public.profiles p set contact_id = s.contact_id from single s where s.profile_id = p.id;

-- 2. A factory's address.
alter table public.factories
  add column recipient_name text check (length(recipient_name) <= 200),
  add column recipient_phone text check (length(recipient_phone) <= 50),
  add column address_line1 text check (length(address_line1) <= 200),
  add column address_line2 text check (length(address_line2) <= 200),
  add column city text check (length(city) <= 200),
  add column state text check (length(state) <= 200),
  add column postal_code text check (length(postal_code) <= 50),
  add constraint factories_address_has_recipient check (
    coalesce(address_line1, address_line2, city, postal_code) is null
    or (coalesce(btrim(recipient_name), '') <> '' and coalesce(btrim(recipient_phone), '') <> ''));

-- 3. Adding a person to a factory, and a factory with its first person.
create function public.add_factory_person(factory_id uuid, first_name text, last_name text, email text, phone text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  address text := lower(btrim(coalesce(email, '')));
  person uuid;
begin
  if not private.is_admin() then
    raise exception 'Only admins can add people to a factory.' using errcode = '42501';
  end if;
  if coalesce(btrim(first_name), '') = '' or coalesce(btrim(last_name), '') = '' then
    raise exception 'Enter the person''s first and last name.';
  end if;
  if address !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter the person''s email.';
  end if;
  -- Someone already in the Dashboard with that email is linked, not added again.
  select c.id into person from public.contacts c where lower(btrim(c.email)) = address order by c.created_at limit 1;
  if person is null then
    insert into public.contacts (first_name, last_name, email, phone)
    values (btrim(first_name), btrim(last_name), address, nullif(btrim(coalesce(phone, '')), ''))
    returning id into person;
  end if;
  insert into public.factory_contacts (factory_id, contact_id) values (add_factory_person.factory_id, person)
  on conflict do nothing;
  return person;
end;
$$;

create function public.add_factory(name text, country text, description text, address jsonb, person jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_factory uuid;
  contact uuid;
  part text;
begin
  if not private.is_admin() then
    raise exception 'Only admins can add factories.' using errcode = '42501';
  end if;
  insert into public.factories (name, country, description, recipient_name, recipient_phone, address_line1, address_line2,
                                city, state, postal_code)
  values (btrim(name), nullif(btrim(coalesce(country, '')), ''), nullif(btrim(coalesce(description, '')), ''),
          nullif(btrim(coalesce(address ->> 'recipient_name', '')), ''), nullif(btrim(coalesce(address ->> 'recipient_phone', '')), ''),
          nullif(btrim(coalesce(address ->> 'address_line1', '')), ''), nullif(btrim(coalesce(address ->> 'address_line2', '')), ''),
          nullif(btrim(coalesce(address ->> 'city', '')), ''), nullif(btrim(coalesce(address ->> 'state', '')), ''),
          nullif(btrim(coalesce(address ->> 'postal_code', '')), ''))
  returning id into new_factory;
  if person is not null then
    contact := public.add_factory_person(new_factory, person ->> 'first_name', person ->> 'last_name', person ->> 'email', person ->> 'phone');
  end if;
  return jsonb_build_object('factory_id', new_factory, 'contact_id', contact);
end;
$$;

revoke all on function public.add_factory_person(uuid, text, text, text, text) from public, anon;
revoke all on function public.add_factory(text, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.add_factory_person(uuid, text, text, text, text) to authenticated;
grant execute on function public.add_factory(text, text, text, jsonb, jsonb) to authenticated;
