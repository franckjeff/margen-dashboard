-- An athlete is a person, and a person is a contact: each athlete now has exactly one contact, which holds their
-- name, email, phone (and WhatsApp) and address. The athlete keeps only what's about them as an athlete: date of
-- birth, disciplines, sizes, jersey, social handle, and MARGEN's clubs, sponsors and status.
--
-- Athletes are saved through save_athlete(), which writes the contact and the athlete together. Marketing users
-- read the contacts of athletes, and athlete users read their own; neither sees any other contact.

-- 1. Every athlete gets a contact made from their own details. Their one-text delivery address becomes the contact's
--    address: its first line in line 1, any further lines (joined with commas) in line 2.
alter table public.athletes add column contact_id uuid;
update public.athletes set contact_id = gen_random_uuid();

insert into public.contacts (id, first_name, last_name, email, phone, address_line1, address_line2, state, country, created_at)
select a.contact_id, btrim(a.first_name), btrim(a.last_name), nullif(lower(btrim(a.email)), ''), nullif(btrim(a.phone), ''),
       addr.lines[1], nullif(array_to_string(addr.lines[2:], ', '), ''), a.state, a.country, a.created_at
from public.athletes a
cross join lateral (
  select array(
    select btrim(l) from regexp_split_to_table(coalesce(a.delivery_address, ''), '\r?\n') l where btrim(l) <> ''
  ) as lines
) addr;

alter table public.athletes
  alter column contact_id set not null,
  add constraint athletes_contact_id_key unique (contact_id),
  add constraint athletes_contact_id_fkey foreign key (contact_id) references public.contacts(id) on delete restrict;

-- 2. The person's details now live only on the contact.
alter table public.athletes
  drop column first_name,
  drop column last_name,
  drop column email,
  drop column phone,
  drop column delivery_address,
  drop column state,
  drop column country;

-- 3. Who's whose contact.
create or replace function private.is_athlete_contact(contact uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.athletes a where a.contact_id = contact);
$$;

create or replace function private.my_athlete_contact()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.contact_id from public.athletes a where a.id = (select private.my_athlete());
$$;

create policy "Marketing users read athletes' contacts" on public.contacts
  for select to authenticated
  using ((select private.is_marketing()) and (select private.is_athlete_contact(contacts.id)));

create policy "Athlete users read their contact" on public.contacts
  for select to authenticated
  using (id = (select private.my_athlete_contact()));

-- 4. An athlete's history: the athlete's own fields, plus the person's fields from the contact, so the "created" and
--    "deleted" entries still say who it was. Changes to the contact are logged by the contacts trigger below. One
--    save changes both the contact and the athlete; their changes go into one history entry.
create or replace function private.athlete_person_of(c public.contacts)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'first_name', c.first_name, 'last_name', c.last_name, 'email', c.email, 'phone', c.phone, 'whatsapp', c.whatsapp,
    'address_line1', c.address_line1, 'address_line2', c.address_line2, 'city', c.city, 'postal_code', c.postal_code,
    'state', c.state, 'country', c.country);
$$;

create or replace function private.record_athlete_event(athlete uuid, athlete_name text, action text, changes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Null when the change came from outside the app (an import, the SQL editor).
  me uuid := (select id from public.profiles where id = (select auth.uid()));
begin
  if action = 'updated' then
    update public.athlete_events e
    set changes = e.changes || record_athlete_event.changes, athlete_name = record_athlete_event.athlete_name
    where e.athlete_id = athlete and e.action = 'updated' and e.changed_at = now() and e.changed_by is not distinct from me;
    if found then
      return;
    end if;
  end if;
  insert into public.athlete_events (athlete_id, athlete_name, action, changes, changed_by)
  values (athlete, record_athlete_event.athlete_name, action, changes, me);
end;
$$;

create or replace function private.log_athlete_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  person jsonb := coalesce(
    (select private.athlete_person_of(c) from public.contacts c where c.id = coalesce(new.contact_id, old.contact_id)),
    '{}'::jsonb);
  old_row jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) || person end;
  new_row jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) || person end;
  changes jsonb := '{}'::jsonb;
  field text;
begin
  foreach field in array array[
    'first_name', 'last_name', 'email', 'phone', 'whatsapp', 'address_line1', 'address_line2', 'city', 'postal_code',
    'state', 'country', 'date_of_birth', 'disciplines', 'status', 'social_handle', 'top_size', 'bottom_size',
    'jersey_name', 'jersey_colors', 'clubs', 'sponsors'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  perform private.record_athlete_event(
    coalesce(new.id, old.id),
    btrim(coalesce(person ->> 'first_name', '') || ' ' || coalesce(person ->> 'last_name', '')),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes);
  return null;
end;
$$;

create or replace function private.log_athlete_contact_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  athlete uuid := (select a.id from public.athletes a where a.contact_id = new.id);
  old_row jsonb := private.athlete_person_of(old);
  new_row jsonb := private.athlete_person_of(new);
  changes jsonb := '{}'::jsonb;
  field text;
begin
  if athlete is null then
    return null;
  end if;
  for field in select jsonb_object_keys(new_row) loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;
  if changes <> '{}'::jsonb then
    perform private.record_athlete_event(athlete, btrim(new.first_name || ' ' || new.last_name), 'updated', changes);
  end if;
  return null;
end;
$$;

create trigger contacts_athlete_audit
  after update on public.contacts
  for each row execute function private.log_athlete_contact_event();

-- 5. Deleting: an athlete's contact goes with the athlete, unless it's also a club's or a factory's contact. A contact
--    that is an athlete's can't be deleted on its own.
create or replace function private.remove_athlete_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.contacts c
  where c.id = old.contact_id
    and not exists (select 1 from public.organization_contacts oc where oc.contact_id = c.id)
    and not exists (select 1 from public.factory_contacts fc where fc.contact_id = c.id);
  return null;
end;
$$;

create trigger athletes_remove_contact
  after delete on public.athletes
  for each row execute function private.remove_athlete_contact();

create or replace function private.keep_athlete_contact()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.athletes a where a.contact_id = old.id) then
    raise exception 'This contact is an athlete. Delete the athlete instead.' using errcode = '23503';
  end if;
  return old;
end;
$$;

create trigger contacts_keep_athlete
  before delete on public.contacts
  for each row execute function private.keep_athlete_contact();

-- 6. Saving an athlete: the contact and the athlete together. Admins and Marketing users add and change any athlete;
--    athlete users change only their own, and never their clubs, sponsors or status (which stay as they were).
--    An admin can make an existing contact an athlete by giving its id when adding one.
create or replace function public.save_athlete(athlete_id uuid, person jsonb, profile jsonb, contact_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_margen boolean := (select private.is_admin()) or (select private.is_marketing());
  the_contact uuid := save_athlete.contact_id;
  the_athlete uuid := save_athlete.athlete_id;
  first text := btrim(coalesce(person ->> 'first_name', ''));
  last text := btrim(coalesce(person ->> 'last_name', ''));
  old_athlete public.athletes;
begin
  if the_athlete is null then
    if not is_margen then
      raise exception 'Only MARGEN can add athletes.' using errcode = '42501';
    end if;
    if the_contact is not null then
      if not (select private.is_admin()) then
        raise exception 'Only admins can make a contact an athlete.' using errcode = '42501';
      end if;
      if not exists (select 1 from public.contacts c where c.id = the_contact) then
        raise exception 'That contact no longer exists.' using errcode = 'P0002';
      end if;
      if exists (select 1 from public.athletes a where a.contact_id = the_contact) then
        raise exception 'That contact is already an athlete.' using errcode = '23505';
      end if;
    end if;
  else
    if not is_margen and the_athlete is distinct from (select private.my_athlete()) then
      raise exception 'You can only change your own athlete details.' using errcode = '42501';
    end if;
    select * into old_athlete from public.athletes a where a.id = the_athlete;
    if not found then
      raise exception 'That athlete no longer exists.' using errcode = 'P0002';
    end if;
    the_contact := old_athlete.contact_id;
  end if;

  if first = '' or last = '' then
    raise exception 'An athlete needs a first and a last name.' using errcode = '23514';
  end if;

  if the_contact is null then
    insert into public.contacts (first_name, last_name) values (first, last) returning id into the_contact;
  end if;

  update public.contacts c set
    first_name = first,
    last_name = last,
    email = nullif(lower(btrim(person ->> 'email')), ''),
    phone = nullif(btrim(person ->> 'phone'), ''),
    whatsapp = coalesce((person ->> 'whatsapp')::boolean, false),
    address_line1 = nullif(btrim(person ->> 'address_line1'), ''),
    address_line2 = nullif(btrim(person ->> 'address_line2'), ''),
    city = nullif(btrim(person ->> 'city'), ''),
    postal_code = nullif(btrim(person ->> 'postal_code'), ''),
    state = nullif(btrim(person ->> 'state'), ''),
    country = nullif(btrim(person ->> 'country'), '')
  where c.id = the_contact;

  if the_athlete is null then
    insert into public.athletes (contact_id, date_of_birth, disciplines, social_handle, top_size, bottom_size,
                                 jersey_name, jersey_colors, clubs, sponsors, status)
    values (
      the_contact,
      nullif(profile ->> 'date_of_birth', '')::date,
      coalesce(array(select jsonb_array_elements_text(profile -> 'disciplines')), '{}'),
      nullif(btrim(profile ->> 'social_handle'), ''),
      nullif(profile ->> 'top_size', ''),
      nullif(btrim(profile ->> 'bottom_size'), ''),
      nullif(btrim(profile ->> 'jersey_name'), ''),
      nullif(btrim(profile ->> 'jersey_colors'), ''),
      coalesce(array(select jsonb_array_elements_text(profile -> 'clubs')), '{}'),
      coalesce(array(select jsonb_array_elements_text(profile -> 'sponsors')), '{}'),
      coalesce(nullif(profile ->> 'status', ''), 'active'))
    returning id into the_athlete;
  else
    update public.athletes a set
      date_of_birth = nullif(profile ->> 'date_of_birth', '')::date,
      disciplines = coalesce(array(select jsonb_array_elements_text(profile -> 'disciplines')), '{}'),
      social_handle = nullif(btrim(profile ->> 'social_handle'), ''),
      top_size = nullif(profile ->> 'top_size', ''),
      bottom_size = nullif(btrim(profile ->> 'bottom_size'), ''),
      jersey_name = nullif(btrim(profile ->> 'jersey_name'), ''),
      jersey_colors = nullif(btrim(profile ->> 'jersey_colors'), ''),
      clubs = case when is_margen and profile ? 'clubs'
                   then coalesce(array(select jsonb_array_elements_text(profile -> 'clubs')), '{}') else old_athlete.clubs end,
      sponsors = case when is_margen and profile ? 'sponsors'
                      then coalesce(array(select jsonb_array_elements_text(profile -> 'sponsors')), '{}') else old_athlete.sponsors end,
      status = case when is_margen and profile ? 'status'
                    then coalesce(nullif(profile ->> 'status', ''), 'active') else old_athlete.status end
    where a.id = the_athlete;
  end if;

  return the_athlete;
end;
$$;

revoke execute on function public.save_athlete(uuid, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.save_athlete(uuid, jsonb, jsonb, uuid) to authenticated;

-- 7. The athlete's name in note emails comes from their contact.
create or replace function private.note_email_details(note_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'athlete_id', a.id,
    'athlete_name', btrim(c.first_name || ' ' || c.last_name),
    'body', n.body,
    'written_by', coalesce(nullif(btrim(coalesce(au.first_name, '') || ' ' || coalesce(au.last_name, '')), ''), au.email),
    'written_at', n.created_at,
    'first_name', (select p.first_name from public.profiles p where p.id = note_email_details.recipient_id))
  from public.notes n
  join public.athletes a on a.id = n.athlete_id
  join public.contacts c on c.id = a.contact_id
  left join public.profiles au on au.id = n.created_by
  where n.id = note_email_details.note_id;
$$;

-- 8. The Dashboard's "contacts on their own": now contacts that are no club's, factory's or athlete's.
create or replace function public.dashboard_counts()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can see the Dashboard counts.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'orders', (select count(*) from public.orders),
    -- Orders in each status now, leaving out archived ones, as on the Orders page.
    'order_statuses', coalesce((
      select jsonb_object_agg(order_status, n)
      from (select order_status, count(*) as n from public.orders where archived_at is null group by order_status) s
    ), '{}'::jsonb),
    -- Orders in production now (not archived) at each production step; 'not_started' when none is set yet.
    'production_statuses', coalesce((
      select jsonb_object_agg(step, n)
      from (
        select coalesce(production_status, 'not_started') as step, count(*) as n
        from public.orders where archived_at is null and order_status = 'in_production' group by 1
      ) s
    ), '{}'::jsonb),
    'new_order_requests', (select count(*) from public.order_requests where status = 'new'),
    -- Must match OPEN_LEAD_STATUSES in src/lib/constants.ts.
    'open_leads', (select count(*) from public.leads where status in ('new', 'contacted', 'qualified')),
    'athletes', (select count(*) from public.athletes),
    'organizations', (select count(*) from public.organizations),
    'contacts', (select count(*) from public.contacts),
    'links', (select count(*) from public.organization_contacts),
    'contacts_without_organization', (
      select count(*) from public.contacts c
      where not exists (select 1 from public.organization_contacts oc where oc.contact_id = c.id)
        and not exists (select 1 from public.factory_contacts fc where fc.contact_id = c.id)
        and not exists (select 1 from public.athletes a where a.contact_id = c.id)
    )
  );
end;
$$;
