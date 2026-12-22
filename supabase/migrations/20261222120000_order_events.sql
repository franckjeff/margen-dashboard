-- Races on the order form are events. Clubs (and admins) search the events on the order form and pick one, or add
-- the event when it's missing; the order request, and the order made from it, keep the event. Whenever someone other
-- than an admin adds an event (a club on the order form, an athlete from their page, a dealer or a Marketing user on
-- Events), every admin gets an "event_added" email to check it. Like the other admin emails, each admin can turn it off.

-- Clubs read events, add them, and change the ones they added, as athletes and dealers do.
drop policy "Event users read events" on public.events;
create policy "Event users read events" on public.events
  for select to authenticated
  using ((select private.my_role()) = any (array['admin', 'marketing', 'athlete', 'dealer', 'club']));
drop policy "Event users add events" on public.events;
create policy "Event users add events" on public.events
  for insert to authenticated
  with check ((select private.my_role()) = any (array['admin', 'marketing', 'athlete', 'dealer', 'club'])
              and created_by = (select auth.uid()));
drop policy "Event users edit the events they added" on public.events;
create policy "Event users edit the events they added" on public.events
  for update to authenticated
  using (created_by = (select auth.uid()) and (select private.my_role()) = any (array['athlete', 'dealer', 'club']))
  with check (created_by = (select auth.uid()));

-- The event an order request is for. Its name and date are copied onto the request too, as before.
alter table public.order_requests add column event_id uuid references public.events(id) on delete set null;

-- The email.
alter table public.email_outbox add column event_id uuid references public.events(id) on delete cascade;
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check
  check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
                  'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
                  'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
                  'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
                  'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention',
                  'event_added'));

create or replace function private.email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
               'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention',
               'event_added'];
$$;

create or replace function private.admin_email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned',
               'task_done', 'task_note_added', 'bug_reported', 'bug_note_from_reporter', 'job_sheet_added', 'event_added'];
$$;

-- Someone other than an admin added an event: one email to each admin.
create function private.queue_event_added_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is null or (select p.role from public.profiles p where p.id = new.created_by) is not distinct from 'admin' then
    return null;
  end if;
  insert into public.email_outbox (kind, event_id, recipient_id, recipient_name, recipient_email)
  select 'event_added', new.id, p.id, nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         lower(btrim(p.email))
  from public.profiles p
  where p.role = 'admin' and p.disabled_at is null and coalesce(btrim(p.email), '') <> '';
  return null;
end;
$$;
revoke all on function private.queue_event_added_emails() from public, anon, authenticated;
create trigger events_added_emails
  after insert on public.events
  for each row execute function private.queue_event_added_emails();

-- The email's details: the event, and who added it.
create function private.event_email_details(event_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'event_id', e.id,
    'event_name', e.name,
    'event_date', to_char(e.event_date, 'FMMon FMDD, YYYY'),
    'event_place', nullif(concat_ws(', ', e.state, e.country), ''),
    'added_by', coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email),
    'added_by_role', initcap(p.role),
    -- A club's organizations, so admins know who it is.
    'organization_name', case when p.role = 'club' then
      (select string_agg(o.name, ', ' order by o.name) from public.organizations o
       where o.id = p.organization_id
          or o.id in (select oc.organization_id from public.organization_contacts oc where oc.contact_id = p.contact_id)) end,
    'first_name', (select r.first_name from public.profiles r where r.id = event_email_details.recipient_id))
  from public.events e
  left join public.profiles p on p.id = e.created_by
  where e.id = event_email_details.event_id;
$$;
revoke all on function private.event_email_details(uuid, uuid) from public, anon, authenticated;

create or replace function public.claim_due_emails(secret text, batch integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  settings public.email_settings;
  emails jsonb;
begin
  if secret is null or secret is distinct from
     (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'email_sender_secret') then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  update public.email_outbox o set status = 'pending'
  where o.status = 'sending' and o.claimed_at < now() - interval '10 minutes';

  select * into settings from public.email_settings;
  if settings.mode = 'off' or settings.paused then
    return jsonb_build_object('settings', to_jsonb(settings), 'emails', '[]'::jsonb);
  end if;

  with due as (
    select o.id from public.email_outbox o
    where o.status = 'pending' and o.send_after <= now()
    order by o.send_after
    limit least(greatest(batch, 1), 50)
    for update skip locked
  ), claimed as (
    update public.email_outbox o
    set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
    from due where o.id = due.id
    returning o.*
  )
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('details',
           case when c.sample then private.sample_email_details(c.kind, c.recipient_id)
                when c.kind = 'note_mention' then private.mention_email_details(c.note_id, c.recipient_id)
                when c.kind = 'event_added' then private.event_email_details(c.event_id, c.recipient_id)
                when c.lead_id is not null then private.lead_email_details(c.lead_id, c.recipient_id)
                when c.task_id is not null then private.task_email_details(c.task_id, c.recipient_id, c.note_id)
                when c.project_id is not null then private.project_email_details(c.project_id, c.recipient_id, c.note_id)
                when c.meeting_id is not null then private.meeting_email_details(c.meeting_id, c.recipient_id)
                when c.bug_report_id is not null then private.bug_email_details(c.bug_report_id, c.note_id, c.recipient_id)
                when c.kind in ('order_note_from_factory', 'order_note_from_admin')
                  then private.order_note_email_details(c.note_id, c.recipient_id, c.contact_id)
                when c.kind = 'job_sheet_added' then private.job_sheet_email_details(c.order_id, c.recipient_id)
                when c.note_id is not null then private.note_email_details(c.note_id, c.recipient_id)
                else private.email_details(c.order_id, c.order_request_id, c.recipient_id, c.contact_id) end)), '[]'::jsonb)
  into emails from claimed c;

  return jsonb_build_object('settings', to_jsonb(settings), 'emails', emails);
end;
$$;

-- A club's order request keeps the event it's for; its name and date are copied, as the Requests page shows them.
drop function public.submit_order_request(text, text, text, text, text, text, jsonb, text, uuid[], date, date, text);
create function public.submit_order_request(organization_name text, contact_name text, email text, phone text, notes text,
  file_name text, lines jsonb, website text default null, addon_ids uuid[] default '{}', needed_by date default null,
  race_date date default null, race_name text default null, event_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request uuid;
  clean_email text := lower(btrim(email));
  event_name text;
  event_day date;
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
       or not (coalesce(l->>'size', '') = any (private.sizes()))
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
  if submit_order_request.event_id is not null then
    select e.name, e.event_date into event_name, event_day from public.events e where e.id = submit_order_request.event_id;
    if not found then
      raise exception 'That race isn''t in the events any more. Choose it again.';
    end if;
  end if;

  insert into public.order_requests (organization_name, contact_name, email, phone, notes, file_name, addon_ids,
    needed_by, race_date, race_name, event_id)
  values (
    btrim(organization_name),
    btrim(contact_name),
    clean_email,
    nullif(btrim(phone), ''),
    nullif(btrim(notes), ''),
    nullif(btrim(file_name), ''),
    coalesce(submit_order_request.addon_ids, '{}'),
    submit_order_request.needed_by,
    case when submit_order_request.event_id is null then submit_order_request.race_date else event_day end,
    case when submit_order_request.event_id is null then nullif(btrim(submit_order_request.race_name), '') else left(event_name, 100) end,
    submit_order_request.event_id
  )
  returning id into request;

  insert into public.order_request_lines (request_id, item_id, size, custom_name, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');
end;
$$;
revoke execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, uuid[], date, date, text, uuid) from public, anon;
grant execute on function public.submit_order_request(text, text, text, text, text, text, jsonb, text, uuid[], date, date, text, uuid) to authenticated;

-- The order made from a request is linked to its event (the database then copies the event's name and date).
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

  insert into public.orders (margen_order_id, organization_id, addon_ids, needed_by, event_id, race_date, race_name)
  select btrim(convert_order_request.margen_order_id), convert_order_request.organization_id, r.addon_ids,
    r.needed_by, r.event_id, r.race_date, r.race_name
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

-- An admin's new order takes an event instead of a typed race.
drop function public.create_order(text, uuid, uuid[], date, date, text, jsonb, text);
create function public.create_order(
  margen_order_id text,
  organization_id uuid default null,
  addon_ids uuid[] default '{}',
  needed_by date default null,
  event_id uuid default null,
  lines jsonb default '[]',
  note text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_order uuid;
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can create orders.' using errcode = '42501';
  end if;
  if coalesce(btrim(margen_order_id), '') = '' then
    raise exception 'Enter a Margen order ID.';
  end if;
  if exists (select 1 from public.orders o where o.margen_order_id = btrim(create_order.margen_order_id)) then
    raise exception 'There''s already an order %.', btrim(create_order.margen_order_id);
  end if;
  if jsonb_typeof(coalesce(lines, '[]')) is distinct from 'array' then
    raise exception 'The order''s items weren''t readable.';
  end if;
  if jsonb_array_length(coalesce(lines, '[]')) > 500 then
    raise exception 'An order can have at most 500 lines.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(lines, '[]')) l
    where not exists (select 1 from public.items i where i.id::text = l->>'item_id')
       or case when l->>'quantity' ~ '^[0-9]{1,5}$' then (l->>'quantity')::integer < 1 else true end
  ) then
    raise exception 'Some lines have an unknown item, or a quantity that isn''t a whole number from 1 to 99999.';
  end if;
  if length(btrim(coalesce(note, ''))) > 5000 then
    raise exception 'The notes can be at most 5000 characters.';
  end if;

  insert into public.orders (margen_order_id, organization_id, addon_ids, needed_by, event_id)
  values (
    btrim(create_order.margen_order_id),
    create_order.organization_id,
    coalesce(create_order.addon_ids, '{}'),
    create_order.needed_by,
    create_order.event_id
  )
  returning id into new_order;

  -- The same item, size and name typed twice is one line.
  insert into public.order_items (order_id, item_id, size, custom_name, quantity)
  select new_order, (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), ''), sum((l->>'quantity')::integer)
  from jsonb_array_elements(coalesce(lines, '[]')) l
  group by (l->>'item_id')::uuid, l->>'size', nullif(btrim(coalesce(l->>'custom_name', '')), '');

  if coalesce(btrim(note), '') <> '' then
    insert into public.notes (order_id, body) values (new_order, btrim(note));
  end if;
  return new_order;
end;
$$;
revoke execute on function public.create_order(text, uuid, uuid[], date, uuid, jsonb, text) from public, anon;
grant execute on function public.create_order(text, uuid, uuid[], date, uuid, jsonb, text) to authenticated;
