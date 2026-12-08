-- When a club needs its order, and the race it's for.
--   needed_by   the day the club needs the order in hand.
--   race        either an event from Events (event_id) or a race typed in (race_date, and a race_name if they like).
--               With an event linked, race_date and race_name are the event's, kept in step when the event changes,
--               so factories and clubs, who can't open Events, still see the race's name and date. Unlinking the
--               event, or deleting it, leaves them as they were.
-- Clubs give both on Submit an order; turning the request into an order copies them. Admins change them on the order,
-- and link the event. Factories see them but can't change them (limit_factory_order_changes allows only its own list).
-- Order history records changes to the three dates and names.
--
-- To undo: supabase/rollbacks/20261209100000_needed_by_and_race_rollback.sql.

alter table public.orders
  add column needed_by date,
  add column event_id uuid references public.events(id) on delete set null,
  add column race_date date,
  add column race_name text check (char_length(race_name) <= 100);
create index orders_event_id_idx on public.orders (event_id);

alter table public.order_requests
  add column needed_by date,
  add column race_date date,
  add column race_name text check (char_length(race_name) <= 100);

-- An order linked to an event takes the event's name and date.
create function private.race_from_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.event_id is not null then
    select e.name, e.event_date into new.race_name, new.race_date from public.events e where e.id = new.event_id;
  end if;
  return new;
end;
$$;
revoke all on function private.race_from_event() from public, anon, authenticated;

create trigger orders_race_from_event
  before insert or update of event_id, race_date, race_name on public.orders
  for each row execute function private.race_from_event();

-- Renaming an event or moving its date updates the orders for it.
create function private.update_event_orders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders o set race_name = new.name, race_date = new.event_date
  where o.event_id = new.id and (o.race_name is distinct from new.name or o.race_date is distinct from new.event_date);
  return null;
end;
$$;
revoke all on function private.update_event_orders() from public, anon, authenticated;

create trigger events_update_orders
  after update of name, event_date on public.events
  for each row execute function private.update_event_orders();

-- Order history: the same as before, plus Needed by and the race.
create or replace function private.log_order_event()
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
  old_name text;
  new_name text;
begin
  foreach field in array array[
    'margen_order_id', 'factory_order_id', 'order_status', 'production_status',
    'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number', 'archived_at', 'hi_vis', 'heavyweight',
    'delivery_name', 'delivery_phone', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city',
    'delivery_state', 'delivery_postal_code', 'delivery_country', 'delivery_note',
    'needed_by', 'race_date', 'race_name'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  -- Store the organization and factory by name, so the trail still reads right if they are renamed or removed later.
  if coalesce(old_row -> 'organization_id', 'null') is distinct from coalesce(new_row -> 'organization_id', 'null') then
    select name into old_name from public.organizations where id = (old_row ->> 'organization_id')::uuid;
    select name into new_name from public.organizations where id = (new_row ->> 'organization_id')::uuid;
    changes := changes || jsonb_build_object('organization', jsonb_build_object('from', old_name, 'to', new_name));
  end if;

  if coalesce(old_row -> 'factory_id', 'null') is distinct from coalesce(new_row -> 'factory_id', 'null') then
    old_name := null;
    new_name := null;
    select name into old_name from public.factories where id = (old_row ->> 'factory_id')::uuid;
    select name into new_name from public.factories where id = (new_row ->> 'factory_id')::uuid;
    changes := changes || jsonb_build_object('factory', jsonb_build_object('from', old_name, 'to', new_name));
  end if;

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  insert into public.order_events (order_id, margen_order_id, action, changes, changed_by)
  values (
    coalesce(new.id, old.id),
    coalesce(new.margen_order_id, old.margen_order_id),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    -- Null when the change came from outside the app (SQL editor, service key).
    (select id from public.profiles where id = auth.uid())
  );
  return null;
end;
$$;

-- Submit an order: as before, plus when they need it and the race it's for.
drop function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean);
create function public.submit_order_request(
  organization_name text, contact_name text, email text, phone text, notes text, file_name text, lines jsonb,
  website text default null, hi_vis boolean default false, heavyweight boolean default false,
  needed_by date default null, race_date date default null, race_name text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request uuid;
  clean_email text := lower(btrim(email));
begin
  if not (select private.is_admin())
     and not exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'club' and p.disabled_at is null) then
    raise exception 'Sign in with your club account to send an order.' using errcode = '42501';
  end if;

  if coalesce(btrim(website), '') <> '' then
    return;
  end if;

  if (select count(*) from public.order_requests r where r.email = clean_email and r.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You''ve sent several order requests in the last hour. Please wait a little before sending another.';
  end if;
  if (select count(*) from public.order_requests r where r.created_at > now() - interval '1 hour') >= 50 then
    raise exception 'We''re receiving a lot of order requests right now. Please try again in an hour.';
  end if;

  if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) = 0 then
    raise exception 'Add at least one item to your order.';
  end if;
  if jsonb_array_length(lines) > 500 then
    raise exception 'An order request can have at most 500 lines.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(lines) l
    where not exists (select 1 from public.items i where i.id::text = l->>'item_id')
       or coalesce(l->>'size', '') not in ('XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '2', '4', '6', '8', '10', '12', '14', '16')
       or case when l->>'quantity' ~ '^[0-9]{1,5}$' then (l->>'quantity')::integer < 1 else true end
  ) then
    raise exception 'Some lines have an unknown item or size, or a quantity that isn''t a whole number from 1 to 99999.';
  end if;
  if exists (select 1 from jsonb_array_elements(lines) l where length(btrim(coalesce(l->>'custom_name', ''))) > 40) then
    raise exception 'A custom name can be at most 40 characters.';
  end if;
  if needed_by < current_date then
    raise exception 'The date you need the order by has already passed.';
  end if;
  if length(btrim(coalesce(race_name, ''))) > 100 then
    raise exception 'A race name can be at most 100 characters.';
  end if;

  insert into public.order_requests (organization_name, contact_name, email, phone, notes, file_name, hi_vis, heavyweight,
    needed_by, race_date, race_name)
  values (
    btrim(organization_name),
    btrim(contact_name),
    clean_email,
    nullif(btrim(phone), ''),
    nullif(btrim(notes), ''),
    nullif(btrim(file_name), ''),
    coalesce(hi_vis, false),
    coalesce(heavyweight, false),
    submit_order_request.needed_by,
    submit_order_request.race_date,
    nullif(btrim(submit_order_request.race_name), '')
  )
  returning id into request;

  insert into public.order_request_lines (request_id, item_id, size, custom_name, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');
end;
$$;
revoke execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean, date, date, text) from public, anon;
grant execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, boolean, boolean, date, date, text) to authenticated;

-- Turning a request into an order: as before, plus Needed by and the race.
create or replace function public.convert_order_request(request_id uuid, margen_order_id text, organization_id uuid default null)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_order uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can turn order requests into orders.';
  end if;
  if not exists (select 1 from public.order_requests r where r.id = request_id and r.status = 'new') then
    raise exception 'This order request has already been handled.';
  end if;
  if coalesce(btrim(margen_order_id), '') = '' then
    raise exception 'Enter a Margen order ID.';
  end if;

  insert into public.orders (margen_order_id, organization_id, hi_vis, heavyweight, needed_by, race_date, race_name)
  select btrim(convert_order_request.margen_order_id), convert_order_request.organization_id, r.hi_vis, r.heavyweight,
    r.needed_by, r.race_date, r.race_name
  from public.order_requests r where r.id = request_id
  returning id into new_order;

  insert into public.order_items (order_id, item_id, size, custom_name, quantity)
  select new_order, l.item_id, l.size, l.custom_name, l.quantity
  from public.order_request_lines l
  where l.request_id = convert_order_request.request_id;

  update public.order_requests r set status = 'converted', order_id = new_order where r.id = request_id;
  return new_order;
end;
$$;
