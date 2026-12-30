-- For now, a person at a factory can be added without an email (asked for 2026-12-30, temporary). One that's typed must
-- still be a real address. To require it again: run the rollback's function as a new migration, and set
-- FACTORY_EMAIL_REQUIRED (src/features/contacts/People.tsx) to true.

create or replace function public.add_factory_person(factory_id uuid, first_name text, last_name text, email text, phone text)
returns uuid
language plpgsql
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
  if address <> '' and address !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Enter the person''s email.';
  end if;
  select c.id into person from public.contacts c where address <> '' and lower(btrim(c.email)) = address order by c.created_at limit 1;
  if person is null then
    insert into public.contacts (first_name, last_name, email, phone)
    values (btrim(first_name), btrim(last_name), nullif(address, ''), nullif(btrim(coalesce(phone, '')), ''))
    returning id into person;
  end if;
  insert into public.factory_contacts (factory_id, contact_id) values (add_factory_person.factory_id, person)
  on conflict do nothing;
  return person;
end;
$$;
