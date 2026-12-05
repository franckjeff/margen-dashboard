-- Rolls back 20261205170000_athletes_as_contacts.sql: athletes hold their own name, email, phone and address again,
-- copied back from their contacts, and those contacts are removed unless a club or a factory also has them. Revert
-- the app commit first. WhatsApp, city and postal code have no place on the athlete: city and postal code go into
-- the one-text delivery address; WhatsApp is lost. History entries written since stay as they are.
begin;

drop trigger contacts_athlete_audit on public.contacts;
drop trigger contacts_keep_athlete on public.contacts;
drop trigger athletes_remove_contact on public.athletes;
drop function public.save_athlete(uuid, jsonb, jsonb, uuid);
drop function private.log_athlete_contact_event();
drop function private.keep_athlete_contact();
drop function private.remove_athlete_contact();
drop policy "Marketing users read athletes' contacts" on public.contacts;
drop policy "Athlete users read their contact" on public.contacts;
drop function private.my_athlete_contact();
drop function private.is_athlete_contact(uuid);

alter table public.athletes
  add column first_name text,
  add column last_name text,
  add column email text,
  add column phone text,
  add column delivery_address text,
  add column state text,
  add column country text;

update public.athletes a set
  first_name = c.first_name,
  last_name = c.last_name,
  email = c.email,
  phone = c.phone,
  delivery_address = left(nullif(concat_ws(E'\n', c.address_line1, c.address_line2,
                                           nullif(concat_ws(' ', c.city, c.postal_code), '')), ''), 500),
  state = c.state,
  country = c.country
from public.contacts c
where c.id = a.contact_id;

alter table public.athletes
  alter column first_name set not null,
  alter column last_name set not null,
  add constraint athletes_email_check check (length(email) <= 320),
  add constraint athletes_phone_check check (length(phone) <= 50),
  add constraint athletes_delivery_address_check check (length(delivery_address) <= 500);

create temporary table athlete_contacts on commit drop as select contact_id from public.athletes;
alter table public.athletes drop column contact_id;
delete from public.contacts c
using athlete_contacts ac
where c.id = ac.contact_id
  and not exists (select 1 from public.organization_contacts oc where oc.contact_id = c.id)
  and not exists (select 1 from public.factory_contacts fc where fc.contact_id = c.id);

create or replace function private.log_athlete_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  new_row jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  changes jsonb := '{}'::jsonb;
  field text;
begin
  foreach field in array array[
    'first_name', 'last_name', 'state', 'country', 'date_of_birth', 'disciplines', 'status', 'email', 'phone',
    'social_handle', 'delivery_address', 'top_size', 'bottom_size', 'jersey_name', 'jersey_colors', 'clubs', 'sponsors'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  insert into public.athlete_events (athlete_id, athlete_name, action, changes, changed_by)
  values (
    coalesce(new.id, old.id),
    btrim(coalesce(new.first_name, old.first_name) || ' ' || coalesce(new.last_name, old.last_name)),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    -- Null when the change came from outside the app (an import, the SQL editor).
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$$;

drop function private.record_athlete_event(uuid, text, text, jsonb);
drop function private.athlete_person_of(public.contacts);

create or replace function private.note_email_details(note_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'athlete_id', a.id,
    'athlete_name', btrim(a.first_name || ' ' || a.last_name),
    'body', n.body,
    'written_by', coalesce(nullif(btrim(coalesce(au.first_name, '') || ' ' || coalesce(au.last_name, '')), ''), au.email),
    'written_at', n.created_at,
    'first_name', (select p.first_name from public.profiles p where p.id = note_email_details.recipient_id))
  from public.notes n
  join public.athletes a on a.id = n.athlete_id
  left join public.profiles au on au.id = n.created_by
  where n.id = note_email_details.note_id;
$$;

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
    )
  );
end;
$$;

delete from supabase_migrations.schema_migrations where version = '20261205170000';
commit;
