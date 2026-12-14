-- Organizations work like factories (20261214150000): an organization is added with its first person at once, and
-- people are added to it by name and email, linking an existing contact with that email rather than making a
-- duplicate. Run as the user, so only admins can (the tables' rules decide).
--
-- To undo it: supabase/rollbacks/20261214160000_organization_people_rollback.sql.

create function public.add_organization_person(organization_id uuid, first_name text, last_name text, email text, phone text)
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
    raise exception 'Only admins can add people to an organization.' using errcode = '42501';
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
  insert into public.organization_contacts (organization_id, contact_id) values (add_organization_person.organization_id, person)
  on conflict do nothing;
  return person;
end;
$$;

create function public.add_organization(name text, address jsonb, person jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_org uuid;
  contact uuid;
begin
  if not private.is_admin() then
    raise exception 'Only admins can add organizations.' using errcode = '42501';
  end if;
  insert into public.organizations (name, recipient_name, recipient_phone, address_line1, address_line2, city, state, postal_code, country)
  values (btrim(name),
          nullif(btrim(coalesce(address ->> 'recipient_name', '')), ''), nullif(btrim(coalesce(address ->> 'recipient_phone', '')), ''),
          nullif(btrim(coalesce(address ->> 'address_line1', '')), ''), nullif(btrim(coalesce(address ->> 'address_line2', '')), ''),
          nullif(btrim(coalesce(address ->> 'city', '')), ''), nullif(btrim(coalesce(address ->> 'state', '')), ''),
          nullif(btrim(coalesce(address ->> 'postal_code', '')), ''), nullif(btrim(coalesce(address ->> 'country', '')), ''))
  returning id into new_org;
  if person is not null then
    contact := public.add_organization_person(new_org, person ->> 'first_name', person ->> 'last_name', person ->> 'email', person ->> 'phone');
  end if;
  return jsonb_build_object('organization_id', new_org, 'contact_id', contact);
end;
$$;

revoke all on function public.add_organization_person(uuid, text, text, text, text) from public, anon;
revoke all on function public.add_organization(text, jsonb, jsonb) from public, anon;
grant execute on function public.add_organization_person(uuid, text, text, text, text) to authenticated;
grant execute on function public.add_organization(text, jsonb, jsonb) to authenticated;
