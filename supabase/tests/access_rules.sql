-- Access-rule tests: checks what each kind of user can and can't see or change, table by table.
--
-- How to run: paste this whole file into the SQL editor of the MARGEN TEST project and run it
-- (it's also safe on MARGEN PROD, the live project). It always ends with
-- an error, on purpose, so that nothing it does is kept: the test users and records it creates,
-- and every change it tries, are all undone. Read the result in the error message:
--   "ACCESS TESTS PASSED: 350 checks"  or  "ACCESS TESTS FAILED: 2 of 350 checks" followed by each failure.
--
-- Each check runs one query as one user, then undoes it, so checks don't affect each other.
-- Expected results:
--   a number  the query returns that count (queries that change rows count the rows changed)
--   denied    the database refuses with a permission error (code 42501)
--   error     the database refuses with any error (e.g. a message from one of our functions)
--   ok        no error
--
-- When you add a table or change who can do what, add checks here.

begin;

-- Test users, one per kind. They exist only while this file runs.
create function pg_temp.user_id(who text) returns uuid language sql immutable as $$
  select case who
    when 'admin' then '0000ace5-0000-4000-8000-000000000001'
    when 'factory' then '0000ace5-0000-4000-8000-000000000002'
    when 'factory_b' then '0000ace5-0000-4000-8000-000000000003'
    when 'club' then '0000ace5-0000-4000-8000-000000000004'
    when 'club_b' then '0000ace5-0000-4000-8000-000000000006'
    when 'admin_b' then '0000ace5-0000-4000-8000-000000000007'
    when 'dealer' then '0000ace5-0000-4000-8000-000000000008'
    when 'athlete' then '0000ace5-0000-4000-8000-000000000009'
    when 'marketing' then '0000ace5-0000-4000-8000-00000000000a'
    when 'designer' then '0000ace5-0000-4000-8000-00000000000b'
    when 'marketing_b' then '0000ace5-0000-4000-8000-00000000000c'
    when 'designer_b' then '0000ace5-0000-4000-8000-00000000000d'
  end::uuid
$$;

create temp table results (n serial, test text, who text, expected text, got text, passed boolean);

create function pg_temp.check(test text, who text, query text, expected text) returns void language plpgsql as $$
declare
  me uuid := pg_temp.user_id(who);
  got text;
begin
  begin
    if who = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      set local role anon;
    else
      perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated', 'email', who || '@access-test.invalid')::text, true);
      set local role authenticated;
    end if;
    if expected ~ '^\d+$' then
      execute query into got;
    else
      execute query;
      got := 'ok';
    end if;
    -- Undo whatever the query changed.
    raise exception using errcode = 'P0099', message = coalesce(got, 'null');
  exception
    when sqlstate 'P0099' then got := sqlerrm;
    when others then got := 'error ' || sqlstate || ': ' || sqlerrm;
  end;
  insert into pg_temp.results (test, who, expected, got, passed)
  values (test, who, expected, got, case expected
    when 'denied' then got like 'error 42501:%'
    when 'error' then got like 'error %'
    else got = expected
  end);
end;
$$;

-- Every kind of email on and sending not paused, whatever the project's Email settings say, so the email checks
-- don't depend on them (undone at the end, like everything else).
update public.email_settings set disabled_kinds = '{}', paused = false;

-- Test data. 0000ace5-… ids can't clash with real records.
insert into auth.users (id, email, aud, role)
select pg_temp.user_id(w), w || '@access-test.invalid', 'authenticated', 'authenticated'
from unnest(array['admin', 'factory', 'factory_b', 'club', 'club_b', 'dealer', 'athlete', 'marketing', 'designer']) w;

insert into public.factories (id, name) values
  ('0000ace5-0000-4000-8000-0000000f0001', 'Access test factory A'),
  ('0000ace5-0000-4000-8000-0000000f0002', 'Access test factory B');

update public.profiles set role = 'admin' where id = pg_temp.user_id('admin');
update public.profiles set role = 'factory', factory_id = '0000ace5-0000-4000-8000-0000000f0001' where id = pg_temp.user_id('factory');
update public.profiles set role = 'factory', factory_id = '0000ace5-0000-4000-8000-0000000f0002' where id = pg_temp.user_id('factory_b');
update public.profiles set role = 'club' where id = pg_temp.user_id('club_b');

-- A style with two items, each in one gender (styles_items_genders migration). Each item has the same id as its
-- gender, as the migration gave them, so the item image checks below name either.
insert into public.styles (id, name) values ('0000ace5-0000-4000-8000-0000000e5001', 'Access test style');
-- It prints names, so its lines can have custom names (custom_name_styles migration).
insert into public.style_addons (style_id, label, unit_price, charge) values ('0000ace5-0000-4000-8000-0000000e5001', 'Access test name print', 5, 'named');
insert into public.catalog_items (id, name, style_id) values
  ('0000ace5-0000-4000-8000-0000000e0001', 'Access test item X', '0000ace5-0000-4000-8000-0000000e5001'),
  ('0000ace5-0000-4000-8000-0000000e0002', 'Access test item Y', '0000ace5-0000-4000-8000-0000000e5001');
insert into public.items (id, item_code, name, catalog_item_id, gender) values
  ('0000ace5-0000-4000-8000-0000000e0001', 'ACCESS-TEST-X', 'Access test item X', '0000ace5-0000-4000-8000-0000000e0001', 'men'),
  ('0000ace5-0000-4000-8000-0000000e0002', 'ACCESS-TEST-Y', 'Access test item Y', '0000ace5-0000-4000-8000-0000000e0002', 'unisex');
insert into public.organizations (id, name) values ('0000ace5-0000-4000-8000-0000000b0001', 'Access test organization');
-- The club user is linked to this organization; club_b isn't linked to any.
update public.profiles set role = 'club', organization_id = '0000ace5-0000-4000-8000-0000000b0001' where id = pg_temp.user_id('club');
-- Dealer, Athlete, Marketing and Designer accounts get nothing yet. The dealer is even linked to the test factory and organization,
-- which must not open anything: only Factory and Club accounts use those links.
update public.profiles set role = 'dealer', factory_id = '0000ace5-0000-4000-8000-0000000f0001',
  organization_id = '0000ace5-0000-4000-8000-0000000b0001' where id = pg_temp.user_id('dealer');
update public.profiles set role = 'athlete' where id = pg_temp.user_id('athlete');
update public.profiles set role = 'marketing' where id = pg_temp.user_id('marketing');
update public.profiles set role = 'designer' where id = pg_temp.user_id('designer');
insert into public.contacts (id, first_name, last_name, email) values ('0000ace5-0000-4000-8000-0000000b0002', 'Access', 'Test', 'org-contact@access-test.invalid');
-- The organization's only contact, so it becomes its default contact.
insert into public.organization_contacts (organization_id, contact_id) values ('0000ace5-0000-4000-8000-0000000b0001', '0000ace5-0000-4000-8000-0000000b0002');
-- Factory A has a default contact with an email and a second contact; factory B's only contact has no email.
insert into public.contacts (id, first_name, last_name, email) values
  ('0000ace5-0000-4000-8000-0000000f0011', 'Factory', 'A', 'factory-a@access-test.invalid'),
  ('0000ace5-0000-4000-8000-0000000f0013', 'Factory', 'A second', null),
  ('0000ace5-0000-4000-8000-0000000f0012', 'Factory', 'B', null);
insert into public.factory_contacts (factory_id, contact_id, is_default) values
  ('0000ace5-0000-4000-8000-0000000f0001', '0000ace5-0000-4000-8000-0000000f0011', true),
  ('0000ace5-0000-4000-8000-0000000f0001', '0000ace5-0000-4000-8000-0000000f0013', false),
  ('0000ace5-0000-4000-8000-0000000f0002', '0000ace5-0000-4000-8000-0000000f0012', false);
-- The test athlete, whose name and details are their contact's.
insert into public.contacts (id, first_name, last_name, email) values ('0000ace5-0000-4000-8000-0000000b0013', 'Access', 'Test', 'athlete@access-test.invalid');
insert into public.athletes (id, contact_id) values ('0000ace5-0000-4000-8000-0000000b0003', '0000ace5-0000-4000-8000-0000000b0013');
insert into public.leads (id, first_name, last_name) values ('0000ace5-0000-4000-8000-0000000b0004', 'Access', 'Test');
insert into public.notes (id, organization_id, body) values ('0000ace5-0000-4000-8000-0000000b0005', '0000ace5-0000-4000-8000-0000000b0001', 'Access test note');
insert into public.notes (lead_id, body) values ('0000ace5-0000-4000-8000-0000000b0004', 'Access test lead note');
-- Order A is factory A's and the test organization's (with item X), order B is factory B's (with item Y).
insert into public.orders (id, margen_order_id, factory_id, organization_id, order_status) values
  ('0000ace5-0000-4000-8000-0000000d0001', 'ACCESS_TEST_A', '0000ace5-0000-4000-8000-0000000f0001', '0000ace5-0000-4000-8000-0000000b0001', 'sent_to_factory'),
  ('0000ace5-0000-4000-8000-0000000d0002', 'ACCESS_TEST_B', '0000ace5-0000-4000-8000-0000000f0002', null, 'sent_to_factory');
insert into public.order_items (id, order_id, item_id, size, quantity) values
  ('0000ace5-0000-4000-8000-0000000c0001', '0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'M', 1),
  ('0000ace5-0000-4000-8000-0000000c0002', '0000ace5-0000-4000-8000-0000000d0002', '0000ace5-0000-4000-8000-0000000e0002', 'M', 1);
insert into public.order_requests (id, organization_name, contact_name, email) values
  ('0000ace5-0000-4000-8000-0000000b0006', 'Access test club', 'Test', 'access-test@example.invalid');
insert into public.order_request_lines (request_id, item_id, size, quantity) values
  ('0000ace5-0000-4000-8000-0000000b0006', '0000ace5-0000-4000-8000-0000000e0001', 'L', 3);
insert into public.scrapbooks (user_id, body) values
  (pg_temp.user_id('club'), 'Club ideas'),
  (pg_temp.user_id('club_b'), 'Other club ideas');
insert into public.app_errors (kind, message) values ('background', 'Access test error');
-- Order A ships, so its organization's default contact has an email waiting. Factory A's default contact
-- has one for order A; order B's is skipped (factory B's contact has no email); the admin has one for
-- the order request. All were queued above.
update public.orders set order_status = 'shipped' where id = '0000ace5-0000-4000-8000-0000000d0001';

-- Adds a file to an order's factory files, as the onedrive function records it, whoever is signed in.
create function pg_temp.add_file(order_id uuid, part text, item text, what text default 'added') returns void
language sql security definer as $f$
  insert into public.order_file_events (order_id, item_id, part, name, action) values (order_id, item, part, item || '.pdf', what);
$f$;
-- A file found in OneDrive under a name of its own.
create function pg_temp.add_copy(order_id uuid, item text, name text) returns void language sql security definer as $f$
  insert into public.order_file_events (order_id, item_id, part, name, action) values (order_id, item, 'factory', name, 'added');
$f$;
-- Steps an order along, one status at a time, up to the target, as an admin, adding and approving its job sheet and
-- its artwork on the way.
create function pg_temp.walk_order(order_id uuid, target text) returns void language plpgsql as $f$
declare
  steps text[] := array['new', 'sent_to_factory', 'factory_accepted', 'artwork_approved', 'in_production', 'shipped'];
  current_step int := array_position(steps, (select order_status from public.orders where id = order_id));
begin
  if target = 'shipped' then
    update public.orders set shipping_method = coalesce(shipping_method, 'Air'), tracking_number = coalesce(tracking_number, 'T1') where id = order_id;
  end if;
  for i in current_step + 1 .. array_position(steps, target) loop
    if steps[i] = 'factory_accepted' then
      perform pg_temp.add_file(order_id, 'document', 'WALK-SHEET');
      perform public.approve_order_files(order_id, 'document', array['WALK-SHEET']);
    elsif steps[i] = 'artwork_approved' then
      perform pg_temp.add_file(order_id, 'factory_artwork', 'WALK-ART');
      perform public.approve_order_files(order_id, 'artwork', array['WALK-ART']);
    else
      update public.orders set order_status = steps[i] where id = order_id;
    end if;
  end loop;
end $f$;
-- Adds an order as the signed-in user with everything a factory needs, but for what's left out, then sends it to
-- factory A: 1 when it's then Sent to factory.
create function pg_temp.send_order(without text default '') returns int language plpgsql as $f$
declare
  made uuid;
begin
  insert into public.orders (margen_order_id, organization_id, delivery_name, delivery_phone, delivery_address_line1, delivery_city, delivery_country)
    values ('ACCESS_TEST_C', case when without <> 'organization' then '0000ace5-0000-4000-8000-0000000b0001'::uuid end,
      nullif('Kai Test', case without when 'recipient' then 'Kai Test' end), nullif('+1 808 555 0100', case without when 'phone' then '+1 808 555 0100' end),
      nullif('1 Test Street', case without when 'address' then '1 Test Street' end), nullif('Honolulu', case without when 'city' then 'Honolulu' end),
      nullif('United States', case without when 'country' then 'United States' end)) returning id into made;
  if without <> 'items' then
    insert into public.order_items (order_id, item_id, size, quantity) values (made, '0000ace5-0000-4000-8000-0000000e0001', 'M', 2);
  end if;
  if without = 'email' then
    update public.contacts set email = null where id = '0000ace5-0000-4000-8000-0000000b0002';
  end if;
  if without = 'factory' then
    update public.orders set order_status = 'sent_to_factory' where id = made;
  else
    update public.orders set factory_id = '0000ace5-0000-4000-8000-0000000f0001' where id = made;
  end if;
  return (select count(*) from public.orders where id = made and order_status = 'sent_to_factory');
end $f$;

-- Changes that cancel or queue emails, run as the signed-in user, counting what the outbox then holds.
create function pg_temp.undo_shipping() returns int language plpgsql as $f$
begin
  update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0001';
  return (select count(*) from public.email_outbox where order_id = '0000ace5-0000-4000-8000-0000000d0001'
          and kind = 'order_shipped' and status = 'cancelled');
end $f$;
create function pg_temp.reassign_order() returns int language plpgsql as $f$
begin
  -- Order A is shipped: step it back to In production, then move it.
  update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0001';
  update public.orders set factory_id = '0000ace5-0000-4000-8000-0000000f0002' where id = '0000ace5-0000-4000-8000-0000000d0001';
  return (select count(*) from public.email_outbox where order_id = '0000ace5-0000-4000-8000-0000000d0001' and kind = 'order_assigned'
          and ((contact_id = '0000ace5-0000-4000-8000-0000000f0011' and status = 'cancelled')
            or (contact_id = '0000ace5-0000-4000-8000-0000000f0012' and status = 'skipped')));
end $f$;
-- Ships order B for an organization with no contacts: nobody to email.
create function pg_temp.ship_to_org_without_contacts() returns int language plpgsql as $f$
begin
  insert into public.organizations (id, name) values ('0000ace5-0000-4000-8000-0000000b0010', 'Access test organization without contacts');
  update public.orders set organization_id = '0000ace5-0000-4000-8000-0000000b0010' where id = '0000ace5-0000-4000-8000-0000000d0002';
  perform pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'shipped');
  return (select count(*) from public.email_outbox where order_id = '0000ace5-0000-4000-8000-0000000d0002' and kind = 'order_shipped'
          and status = 'skipped' and last_error like '%has no default contact.');
end $f$;
-- Adds a contact as the signed-in user: 1 when it's linked to their factory, 10 to their organization.
create function pg_temp.add_contact() returns int language plpgsql as $f$
declare
  made uuid := public.add_my_contact(' New ', 'Person', 'New@Example.invalid');
begin
  return (select count(*) from public.factory_contacts where contact_id = made)
       + 10 * (select count(*) from public.organization_contacts where contact_id = made);
end $f$;
-- Makes factory A's second contact the default: how many defaults factory A then has.
create function pg_temp.switch_factory_default() returns int language plpgsql as $f$
begin
  update public.factory_contacts set is_default = true where contact_id = '0000ace5-0000-4000-8000-0000000f0013';
  return (select count(*) from public.factory_contacts where factory_id = '0000ace5-0000-4000-8000-0000000f0001' and is_default and contact_id = '0000ace5-0000-4000-8000-0000000f0013')
       + (select count(*) from public.factory_contacts where factory_id = '0000ace5-0000-4000-8000-0000000f0001' and is_default and contact_id <> '0000ace5-0000-4000-8000-0000000f0013');
end $f$;

-- Sends a quote request (website is the bot trap) as the signed-in user, then counts, as the test's owner (who
-- sees everything), the lead it made: 10 per lead, plus 1 when exactly every admin with an email has one waiting.
create function pg_temp.quote_makes_lead(website text) returns int language plpgsql as $f$
begin
  perform public.submit_quote_request(' Jane ', 'van Dyke', 'Lead test club', 'Lead-Test@Example.invalid', '', 'Spain', ' Hello ', website);
  return pg_temp.quote_lead_count();
end $f$;
create function pg_temp.quote_lead_count() returns int language plpgsql security definer as $f$
begin
  return 10 * (select count(*) from public.leads l
               where l.email = 'lead-test@example.invalid' and l.first_name = 'Jane' and l.last_name = 'van Dyke'
                 and l.source = 'Quote request' and l.organization_name = 'Lead test club' and l.country = 'Spain'
                 and l.phone is null and l.notes = 'Hello')
       + (select (count(*) > 0 and count(*) = (select count(*) from public.profiles where role = 'admin' and coalesce(btrim(email), '') <> ''))::int
          from public.email_outbox o join public.leads l on l.id = o.lead_id join public.profiles p on p.id = o.recipient_id
          where l.email = 'lead-test@example.invalid' and o.kind = 'quote_request' and o.status = 'pending' and p.role = 'admin');
end $f$;

-- Adds, edits and deletes a note about the test athlete as the signed-in admin. One point each when:
-- every other admin with an email gets an "added" email, the admin who wrote it gets none, an edit sends
-- nothing more, and deleting the note drops its waiting emails.
create function pg_temp.athlete_note_emails() returns int language plpgsql as $f$
declare
  note uuid;
  others int := (select count(*) from public.profiles where role = 'admin' and coalesce(btrim(email), '') <> '' and id <> auth.uid());
  score int := 0;
begin
  insert into public.notes (athlete_id, body) values ('0000ace5-0000-4000-8000-0000000b0003', 'Athlete note') returning id into note;
  score := score + (select (count(*) = others)::int from public.email_outbox where note_id = note and kind = 'athlete_note_added' and status = 'pending');
  score := score + (select (count(*) = 0)::int from public.email_outbox where note_id = note and recipient_id = auth.uid());
  update public.notes set body = 'Athlete note, edited' where id = note;
  score := score + (select (count(*) = others)::int from public.email_outbox where note_id = note);
  delete from public.notes where id = note;
  score := score + (select (count(*) = 0)::int from public.email_outbox where note_id = note);
  return score;
end $f$;

-- Turns kinds of email off and on as the signed-in admin. One point each when: turning order request
-- emails off cancels the waiting one, a quote request while quote emails are off is logged as cancelled
-- for every admin, a sample still goes out while its kind is off, and turning both on again empties the list.
create function pg_temp.turn_emails_off() returns int language plpgsql as $f$
declare
  score int := 0;
begin
  perform public.set_email_kind_enabled('order_request', false);
  score := score + (select (count(*) > 0 and count(*) filter (where status = 'pending') = 0)::int from public.email_outbox
                    where order_request_id = '0000ace5-0000-4000-8000-0000000b0006' and last_error = 'Not sent: these emails were turned off.');
  perform public.set_email_kind_enabled('quote_request', false);
  perform public.submit_quote_request('Off', 'Test', '', 'off-test@example.invalid', '', '', 'Hi', '');
  score := score + (select (count(*) > 0 and bool_and(o.status = 'cancelled'))::int
                    from public.email_outbox o join public.leads l on l.id = o.lead_id where l.email = 'off-test@example.invalid');
  perform public.send_sample_email('quote_request');
  score := score + (select (count(*) = 1)::int from public.email_outbox where sample and kind = 'quote_request' and status = 'pending' and recipient_id = auth.uid());
  perform public.set_email_kind_enabled('order_request', true);
  perform public.set_email_kind_enabled('quote_request', true);
  score := score + (select (disabled_kinds = '{}')::int from public.email_settings);
  return score;
end $f$;
-- The signed-in admin stops getting quote request emails, then gets them again. One point each when:
-- stopping cancels the one waiting for them, it's recorded on their profile, the next quote request
-- queues nothing for them, a sample still reaches them, and getting them again empties the list.
create function pg_temp.mute_admin_email() returns int language plpgsql as $f$
declare
  score int := 0;
begin
  perform public.submit_quote_request('Mute', 'One', '', 'mute-one@example.invalid', '', '', 'Hi', '');
  perform public.set_admin_email(auth.uid(), 'quote_request', false);
  score := score + (select (count(*) = 1 and bool_and(o.status = 'cancelled'))::int
                    from public.email_outbox o join public.leads l on l.id = o.lead_id
                    where l.email = 'mute-one@example.invalid' and o.recipient_id = auth.uid());
  score := score + (select ('quote_request' = any (muted_email_kinds))::int from public.profiles where id = auth.uid());
  perform public.submit_quote_request('Mute', 'Two', '', 'mute-two@example.invalid', '', '', 'Hi', '');
  score := score + (select (count(*) = 0)::int from public.email_outbox o join public.leads l on l.id = o.lead_id
                    where l.email = 'mute-two@example.invalid' and o.recipient_id = auth.uid());
  perform public.send_sample_email('quote_request');
  score := score + (select (count(*) = 1)::int from public.email_outbox where sample and kind = 'quote_request' and recipient_id = auth.uid());
  perform public.set_admin_email(auth.uid(), 'quote_request', true);
  score := score + (select (muted_email_kinds = '{}')::int from public.profiles where id = auth.uid());
  return score;
end $f$;
-- Changes the sender and wait as the signed-in user: 1 when the settings then have them.
create function pg_temp.change_sender() returns int language plpgsql as $f$
begin
  perform public.set_email_sender('  Access Test <test@example.invalid> ', 7);
  return (select (from_address = 'Access Test <test@example.invalid>' and delay_minutes = 7)::int from public.email_settings);
end $f$;
-- Order notes. The test's owner (who sees everything) adds a note to each test order, signed out for a
-- moment so the notes aren't in the signed-in user's name, then the signed-in user counts the order notes they can see.
create function pg_temp.add_owner_order_notes() returns void language plpgsql security definer as $f$
declare
  claims text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims', '', true);
  insert into public.notes (order_id, body) values
    ('0000ace5-0000-4000-8000-0000000d0001', 'Order A note'),
    ('0000ace5-0000-4000-8000-0000000d0002', 'Order B note');
  perform set_config('request.jwt.claims', claims, true);
end $f$;
create function pg_temp.order_notes_seen() returns int language plpgsql as $f$
begin
  perform pg_temp.add_owner_order_notes();
  return (select count(*) from public.notes where order_id in ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000d0002'));
end $f$;
-- How many emails of a kind a note queued, counted by the test's owner (factories can't read the outbox).
create function pg_temp.note_emails(note uuid, kind text) returns int language sql security definer as $f$
  select count(*)::int from public.email_outbox o where o.note_id = note and o.kind = note_emails.kind and o.status = 'pending';
$f$;
-- The admins who get emails: with an address, and not automation accounts (which never get emails).
create function pg_temp.admins_with_email() returns int language sql security definer as $f$
  select count(*)::int from public.profiles where role = 'admin' and coalesce(btrim(email), '') <> '' and not automation;
$f$;
-- The signed-in factory user adds a note to their order: 1 when it's marked as the factory's and
-- emails every admin with an email address.
create function pg_temp.factory_note_emails() returns int language plpgsql as $f$
declare
  note uuid;
  admins int;
begin
  insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0001', 'From the factory') returning id into note;
  admins := pg_temp.admins_with_email();
  return (select (n.from_factory and pg_temp.note_emails(note, 'order_note_from_factory') = admins and admins > 0)::int
          from public.notes n where n.id = note);
end $f$;
-- The signed-in admin adds order notes. One point each when: a note on order A emails factory A's default
-- contact, one on order B is logged as Nobody to email (factory B's contact has no email), and a note
-- about an organization sends no order note email.
create function pg_temp.admin_note_emails() returns int language plpgsql as $f$
declare
  note uuid;
  score int := 0;
begin
  insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0001', 'From MARGEN') returning id into note;
  score := score + (select (count(*) = 1)::int from public.email_outbox
                    where note_id = note and kind = 'order_note_from_admin' and status = 'pending' and recipient_email = 'factory-a@access-test.invalid');
  insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0002', 'From MARGEN') returning id into note;
  score := score + (select (count(*) = 1)::int from public.email_outbox where note_id = note and kind = 'order_note_from_admin' and status = 'skipped');
  insert into public.notes (organization_id, body) values ('0000ace5-0000-4000-8000-0000000b0001', 'Not about an order') returning id into note;
  score := score + (select (count(*) = 0)::int from public.email_outbox where note_id = note);
  return score;
end $f$;
-- The signed-in factory user deletes notes on their order: 1 per own note deleted, 10 per note by someone else.
create function pg_temp.factory_deletes_notes() returns int language plpgsql as $f$
declare
  own int;
  others int;
begin
  perform pg_temp.add_owner_order_notes();
  insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0001', 'Mine');
  with x as (delete from public.notes where order_id is not null and created_by = auth.uid() returning 1) select count(*) into own from x;
  with x as (delete from public.notes where order_id is not null returning 1) select count(*) into others from x;
  return own + 10 * others;
end $f$;
-- The signed-in user takes order A off Shipped, then ships it: 1 when the order then
-- goes back to In production, 10 when it then becomes Shipped. With details, it first gets a shipping method and a
-- tracker, which a factory needs to ship.
create function pg_temp.unship_and_ship(with_details boolean default false) returns int language plpgsql as $f$
declare
  score int := 0;
begin
  if with_details then
    update public.orders set shipping_method = 'Air', tracking_number = 'T1' where id = '0000ace5-0000-4000-8000-0000000d0001';
  end if;
  update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0001';
  score := score + (select (order_status = 'in_production')::int from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001');
  update public.orders set order_status = 'shipped' where id = '0000ace5-0000-4000-8000-0000000d0001';
  score := score + 10 * (select (order_status = 'shipped')::int from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001');
  return score;
end $f$;
-- The signed-in user (a factory or an admin) ships order A: 1 when it's refused with no shipping method or tracker, 10 when refused with a blank
-- tracker, 100 when it ships once both are there and gets today as its actual shipping date, 1000 when the tracker
-- then can't be removed.
create function pg_temp.factory_ships_with_details() returns int language plpgsql as $f$
declare
  a constant uuid := '0000ace5-0000-4000-8000-0000000d0001';
  score int := 0;
  shipped_on date;
begin
  update public.orders set order_status = 'in_production', actual_ship_date = null, shipping_method = null, tracking_number = null where id = a;
  begin
    update public.orders set order_status = 'shipped' where id = a;
  exception when check_violation then score := score + 1;
  end;
  update public.orders set shipping_method = 'Air', tracking_number = ' ' where id = a;
  begin
    update public.orders set order_status = 'shipped' where id = a;
  exception when check_violation then score := score + 10;
  end;
  update public.orders set tracking_number = 'T1' where id = a;
  update public.orders set order_status = 'shipped' where id = a returning actual_ship_date into shipped_on;
  score := score + 100 * (shipped_on is not distinct from current_date)::int;
  begin
    update public.orders set tracking_number = null where id = a;
  exception when check_violation then score := score + 1000;
  end;
  return score;
end $f$;
-- Moves order B around as an admin: 1 when factory A gets it back at Sent to factory, 10 when taking the factory off
-- makes it New, 100 when choosing a factory again sends it, 1000 when a move once it's In production goes back to Sent
-- to factory with both files to approve again.
create function pg_temp.assign_around() returns int language plpgsql as $f$
declare
  b constant uuid := '0000ace5-0000-4000-8000-0000000d0002';
  score int := 0;
  o text;
  f uuid;
begin
  perform pg_temp.walk_order(b, 'factory_accepted');
  update public.orders set factory_id = '0000ace5-0000-4000-8000-0000000f0001' where id = b returning order_status into o;
  score := score + (o = 'sent_to_factory')::int;
  update public.orders set factory_id = null where id = b returning order_status into o;
  score := score + 10 * (o = 'new')::int;
  update public.orders set organization_id = '0000ace5-0000-4000-8000-0000000b0001', delivery_name = 'Kai Test', delivery_phone = '+1 808 555 0100',
    delivery_address_line1 = '1 Test Street', delivery_city = 'Honolulu', delivery_country = 'United States' where id = b;
  update public.orders set factory_id = '0000ace5-0000-4000-8000-0000000f0002' where id = b returning order_status into o;
  score := score + 100 * (o = 'sent_to_factory')::int;
  perform pg_temp.walk_order(b, 'in_production');
  update public.orders set factory_id = '0000ace5-0000-4000-8000-0000000f0001' where id = b returning order_status, factory_id into o, f;
  score := score + 1000 * (o = 'sent_to_factory' and f = '0000ace5-0000-4000-8000-0000000f0001' and not exists (select 1 from public.order_approvals where order_id = b))::int;
  return score;
end $f$;
-- Pauses sending as the signed-in user: 1 when the settings then say paused.
create function pg_temp.pause_sending() returns int language plpgsql as $f$
begin
  perform public.set_email_sending_paused(true);
  return (select paused::int from public.email_settings);
end $f$;

-- Admin-only tables: everyone but admins sees nothing and can't add, change or delete.
-- (The linked club also sees its own organization: checked further down.)
do $$
declare
  t text;
  who text;
begin
  foreach t in array array['organizations', 'contacts', 'organization_contacts', 'athletes', 'leads', 'notes',
                           'order_requests', 'order_request_lines', 'order_events', 'athlete_events', 'app_errors'] loop
    perform pg_temp.check(t || ': admin sees them', 'admin', format('select (count(*) > 0)::int from public.%I', t), '1');
    foreach who in array array['anon', 'club', 'club_b', 'factory'] loop
      continue when t = 'organizations' and who = 'club';
      -- Factory and club users see their own contacts: checked further down.
      continue when t = 'contacts' and who in ('club', 'factory');
      continue when t = 'organization_contacts' and who = 'club';
      perform pg_temp.check(t || ': sees nothing', who, format('select count(*) from public.%I', t), '0');
      perform pg_temp.check(t || ': can''t delete', who, format('with x as (delete from public.%I returning 1) select count(*) from x', t), '0');
    end loop;
  end loop;
end $$;

-- Adding to admin-only tables.
select pg_temp.check('organizations: admin can add', 'admin', $q$insert into public.organizations (name) values ('New')$q$, 'ok');
select pg_temp.check('organizations: no two with the same name, whatever the case, spaces or punctuation', 'admin', $q$insert into public.organizations (name) values ('ACCESS TEST  organization.')$q$, 'error');
select pg_temp.check('organizations: can''t add', 'club', $q$insert into public.organizations (name) values ('New')$q$, 'denied');
select pg_temp.check('organizations: can''t add', 'anon', $q$insert into public.organizations (name) values ('New')$q$, 'denied');
select pg_temp.check('contacts: can''t add', 'club_b', $q$insert into public.contacts (first_name, last_name) values ('A', 'B')$q$, 'denied');
select pg_temp.check('athletes: can''t add', 'factory', $q$insert into public.athletes (contact_id) values ('0000ace5-0000-4000-8000-0000000f0013')$q$, 'denied');
select pg_temp.check('athletes: can''t save one', 'factory', $q$select public.save_athlete(null, '{"first_name":"A","last_name":"B"}', '{}')$q$, 'denied');
select pg_temp.check('athletes: can''t save one', 'club', $q$select public.save_athlete(null, '{"first_name":"A","last_name":"B"}', '{}')$q$, 'denied');
select pg_temp.check('athletes: can''t save one', 'anon', $q$select public.save_athlete(null, '{"first_name":"A","last_name":"B"}', '{}')$q$, 'denied');
select pg_temp.check('athletes: can''t change one', 'club', $q$select public.save_athlete('0000ace5-0000-4000-8000-0000000b0003', '{"first_name":"A","last_name":"B"}', '{}')$q$, 'denied');
select pg_temp.check('contacts: a club sees no athlete''s contact', 'club', $q$select count(*) from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0013'$q$, '0');
select pg_temp.check('contacts: a factory sees no athlete''s contact', 'factory', $q$select count(*) from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0013'$q$, '0');
select pg_temp.check('leads: can''t add', 'anon', $q$insert into public.leads (first_name, last_name) values ('A', 'B')$q$, 'denied');
select pg_temp.check('leads: can''t change', 'club', $q$with x as (update public.leads set status = 'lost' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('leads: admin can change', 'admin', $q$with x as (update public.leads set status = 'lost' where id = '0000ace5-0000-4000-8000-0000000b0004' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('notes: can''t add', 'factory', $q$insert into public.notes (factory_id, body) values ('0000ace5-0000-4000-8000-0000000f0001', 'x')$q$, 'denied');
-- Lead notes are for admins only, like leads.
select pg_temp.check('notes: can''t add to a lead', 'club', $q$insert into public.notes (lead_id, body) values ('0000ace5-0000-4000-8000-0000000b0004', 'x')$q$, 'denied');
select pg_temp.check('notes: lead notes hidden', 'club', $q$select count(*) from public.notes where lead_id is not null$q$, '0');
select pg_temp.check('notes: lead notes hidden', 'factory', $q$select count(*) from public.notes where lead_id is not null$q$, '0');
select pg_temp.check('notes: admin sees lead notes', 'admin', $q$select count(*) from public.notes where lead_id = '0000ace5-0000-4000-8000-0000000b0004'$q$, '1');
select pg_temp.check('order_requests: can''t add directly', 'anon', $q$insert into public.order_requests (organization_name, contact_name, email) values ('A', 'B', 'a@b.co')$q$, 'denied');
select pg_temp.check('order_events: can''t add', 'admin', $q$insert into public.order_events (order_id, margen_order_id, action) values ('0000ace5-0000-4000-8000-0000000d0001', 'X', 'updated')$q$, 'denied');
select pg_temp.check('order_events: admin can''t change the history', 'admin', $q$with x as (update public.order_events set action = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order_events: admin can''t delete the history', 'admin', $q$with x as (delete from public.order_events returning 1) select count(*) from x$q$, '0');
select pg_temp.check('app_errors: can''t add directly', 'club', $q$insert into public.app_errors (kind, message) values ('crash', 'x')$q$, 'denied');
select pg_temp.check('app_errors: admin can clear', 'admin', $q$with x as (delete from public.app_errors where message = 'Access test error' returning 1) select count(*) from x$q$, '1');

-- Orders: admins see all; a factory sees and updates only its own, and only some fields.
select pg_temp.check('orders: admin sees both test orders', 'admin', $q$select count(*) from public.orders where margen_order_id like 'ACCESS_TEST_%'$q$, '2');
select pg_temp.check('orders: factory sees only its own', 'factory', $q$select count(*) from public.orders where factory_id is distinct from '0000ace5-0000-4000-8000-0000000f0001'$q$, '0');
select pg_temp.check('orders: factory sees its order', 'factory', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '1');
select pg_temp.check('orders: other factory doesn''t see it', 'factory_b', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '0');
select pg_temp.check('orders: unlinked club sees nothing', 'club_b', $q$select count(*) from public.orders$q$, '0');
select pg_temp.check('orders: sees nothing', 'anon', $q$select count(*) from public.orders$q$, '0');
select pg_temp.check('orders: factory takes its order back from Shipped', 'factory', $q$with x as (update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('orders: factory updates shipping details', 'factory', $q$with x as (update public.orders set tracking_number = 'T1', shipping_method = 'Air', estimated_ship_date = current_date, actual_ship_date = current_date where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('orders: factory sets the factory order ID', 'factory', $q$with x as (update public.orders set factory_order_id = 'ACCESS-TEST-F1' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('orders: factory can''t update another factory''s order', 'factory', $q$with x as (update public.orders set order_status = 'factory_accepted' where id = '0000ace5-0000-4000-8000-0000000d0002' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('orders: factory can''t cancel its order', 'factory', $q$update public.orders set order_status = 'cancelled' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('orders: factory can''t change the Margen order ID', 'factory', $q$update public.orders set margen_order_id = 'X' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('orders: factory can''t change the organization', 'factory', $q$update public.orders set organization_id = null where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('orders: factory can''t hand the order to another factory', 'factory', $q$update public.orders set factory_id = '0000ace5-0000-4000-8000-0000000f0002' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('orders: factory can''t add', 'factory', $q$insert into public.orders (margen_order_id, factory_id) values ('ACCESS_TEST_NEW', '0000ace5-0000-4000-8000-0000000f0001')$q$, 'denied');
select pg_temp.check('orders: factory can''t delete', 'factory', $q$with x as (delete from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '0');
-- Delivery details: admins fill them in, the order's factory reads them but can't change them.
select pg_temp.check('orders: admin sets the delivery details of an order that hasn''t shipped', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.orders (margen_order_id) values ('ACCESS_TEST_DELIVERY') returning id into made;
  update public.orders set delivery_name = 'Access Test', delivery_city = 'Sydney', delivery_note = 'Call first' where id = made;
  if not found then raise exception 'not changed'; end if;
end $d$$q$, 'ok');
-- Order A has shipped, so its delivery details are set here as if before it shipped.
alter table public.orders disable trigger keep_shipped_delivery;
update public.orders set delivery_name = 'Access Test', delivery_city = 'Sydney', delivery_note = 'Call first' where id = '0000ace5-0000-4000-8000-0000000d0001';
alter table public.orders enable trigger keep_shipped_delivery;
select pg_temp.check('orders: factory reads the delivery details of its order', 'factory', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' and delivery_name = 'Access Test' and delivery_city = 'Sydney'$q$, '1');
select pg_temp.check('orders: other factory doesn''t read them', 'factory_b', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' and delivery_name is not null$q$, '0');
select pg_temp.check('orders: factory can''t change the delivery details', 'factory', $q$update public.orders set delivery_city = 'Elsewhere' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: factory can''t clear the shipping note', 'factory', $q$update public.orders set delivery_note = null where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: delivery changes show in the order history', 'admin', $q$select count(*) from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0001' and changes ? 'delivery_city'$q$, '1');
select pg_temp.check('orders: can''t add', 'club', $q$insert into public.orders (margen_order_id) values ('ACCESS_TEST_NEW')$q$, 'denied');
select pg_temp.check('orders: can''t change', 'club', $q$with x as (update public.orders set order_status = 'shipped' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('orders: admin can cancel an order in production', 'admin', $q$with x as (update public.orders set order_status = 'cancelled' where id = '0000ace5-0000-4000-8000-0000000d0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('orders: Done is no longer an order status', 'admin', $q$update public.orders set order_status = 'done' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: the old Received is no longer an order status', 'admin', $q$update public.orders set order_status = 'received' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: a factory ships its order, and undoing it takes it back', 'factory', $q$select pg_temp.unship_and_ship(true)$q$, '11');
select pg_temp.check('orders: a factory ships only with a shipping method and a tracker, and today''s date if none', 'factory', $q$select pg_temp.factory_ships_with_details()$q$, '1111');
select pg_temp.check('orders: an admin ships an order, and undoing it takes it back', 'admin', $q$select pg_temp.unship_and_ship(true)$q$, '11');
select pg_temp.check('orders: an admin ships only with a shipping method and a tracker, and today''s date if none', 'admin', $q$select pg_temp.factory_ships_with_details()$q$, '1111');
select pg_temp.check('orders: a shipped order can''t go back more than one step', 'admin', $q$update public.orders set order_status = 'factory_accepted' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: a shipped order can''t be cancelled', 'admin', $q$update public.orders set order_status = 'cancelled' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: admin can''t jump an order to Shipped', 'admin', $q$update public.orders set order_status = 'shipped' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'error');
select pg_temp.check('orders: a new order can''t start at another status', 'admin', $q$insert into public.orders (margen_order_id, order_status) values ('ACCESS_TEST_C', 'factory_accepted')$q$, 'error');
select pg_temp.check('orders: a new order can''t start with a factory', 'admin', $q$insert into public.orders (margen_order_id, factory_id) values ('ACCESS_TEST_C', '0000ace5-0000-4000-8000-0000000f0001')$q$, 'error');
select pg_temp.check('orders: an order starts New', 'admin', $q$with x as (insert into public.orders (margen_order_id) values ('ACCESS_TEST_C') returning order_status, factory_id) select count(*) from x where order_status = 'new' and factory_id is null$q$, '1');
-- An order must be complete before a factory gets it.
select pg_temp.check('orders: choosing a factory sends a complete order to it', 'admin', $q$select pg_temp.send_order()$q$, '1');
select pg_temp.check('orders: can''t be sent to a factory without its ' || missing, 'admin', format($q$select pg_temp.send_order(%L)$q$, missing), 'error')
from unnest(array['organization', 'email', 'items', 'recipient', 'phone', 'address', 'city', 'country', 'factory']) missing;
select pg_temp.check('orders: once sent, its delivery address can''t be taken away', 'admin', $q$select pg_temp.send_order(); update public.orders set delivery_city = ' ' where margen_order_id = 'ACCESS_TEST_C'$q$, 'error');
select pg_temp.check('orders: once sent, its delivery address can be changed', 'admin', $q$select pg_temp.send_order(); update public.orders set delivery_city = 'Kailua' where margen_order_id = 'ACCESS_TEST_C'$q$, 'ok');
select pg_temp.check('orders: back to New takes the factory off', 'admin', $q$with x as (update public.orders set order_status = 'new' where id = '0000ace5-0000-4000-8000-0000000d0002' returning factory_id) select count(*) from x where factory_id is null$q$, '1');
-- One step at a time, each by who it belongs to.
select pg_temp.check('orders: a factory can''t accept it itself', 'factory_b', $q$update public.orders set order_status = 'factory_accepted' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'denied');
select pg_temp.check('orders: nor can an admin, without an approved job sheet or PI', 'admin', $q$update public.orders set order_status = 'factory_accepted' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'error');
select pg_temp.check('orders: a factory can''t undo MARGEN sending it', 'factory_b', $q$update public.orders set order_status = 'new' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'denied');
select pg_temp.check('orders: a factory can''t jump to In production', 'factory_b', $q$update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'denied');
select pg_temp.check('orders: admins can''t jump a step either', 'admin', $q$update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'error');
select pg_temp.check('orders: a cancelled order can''t change', 'admin', $q$update public.orders set order_status = 'cancelled' where id = '0000ace5-0000-4000-8000-0000000d0002'; update public.orders set order_status = 'sent_to_factory' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'error');
select pg_temp.check('orders: the factory can''t be taken off once the artwork is approved', 'admin', $q$select pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'artwork_approved'); update public.orders set factory_id = null where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'error');
-- Approving the factory's job sheet or PI, then its artwork: each needs its own file, and nobody can skip one.
select pg_temp.check('approve_order_files: no ' || step || ' without its file', 'admin', format($q$select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', %L, array['NOT-THERE'])$q$, step), 'error') from unnest(array['document', 'artwork', 'other']) step;
-- 'factory' is a file nobody said the kind of, such as one put straight in OneDrive.
select pg_temp.check('approve_order_files: a file put straight in OneDrive, as the job sheet or PI and then the artwork', 'admin', $q$do $d$
declare s jsonb;
begin
  perform pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory', 'F1');
  s := public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002');
  if jsonb_array_length(s -> 'document' -> 'files') <> 1 or jsonb_array_length(s -> 'artwork' -> 'files') <> 0 then raise exception 'not waiting as the job sheet'; end if;
  perform public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1']);
  if jsonb_array_length(public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002') -> 'artwork' -> 'files') <> 0 then raise exception 'the job sheet waits as artwork'; end if;
  perform pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory', 'F2');
  s := public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002');
  if jsonb_array_length(s -> 'document' -> 'files') <> 0 or s -> 'artwork' -> 'files' -> 0 ->> 'item_id' <> 'F2' then raise exception 'not waiting as the artwork'; end if;
  perform public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'artwork', array['F2']);
end $d$$q$, 'ok');
select pg_temp.check('approve_order_files: the approved job sheet isn''t the artwork, wherever it was added', 'admin', $q$select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory', 'F1'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1']); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'artwork', array['F1'])$q$, 'error');
select pg_temp.check('approve_order_files: a copy of the approved job sheet, with its name, doesn''t wait as artwork', 'admin', $q$do $d$ begin perform pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory', 'F1'); perform public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1']); perform pg_temp.add_copy('0000ace5-0000-4000-8000-0000000d0002', 'F1-copy', 'F1.pdf'); perform pg_temp.add_copy('0000ace5-0000-4000-8000-0000000d0002', 'F1-1', 'Old/f1 1.pdf'); perform pg_temp.add_copy('0000ace5-0000-4000-8000-0000000d0002', 'F1-2', 'F1(2).pdf'); if jsonb_array_length(public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002') -> 'artwork' -> 'files') <> 0 then raise exception 'waits'; end if; perform pg_temp.add_copy('0000ace5-0000-4000-8000-0000000d0002', 'ART', 'F1 M.pdf'); perform public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'artwork', array['ART']); end $d$$q$, 'ok');
select pg_temp.check('approve_order_files: MARGEN''s own files aren''t the factory''s', 'admin', $q$select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'margen', 'F1'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1'])$q$, 'error');
select pg_temp.check('order_file_events: a file found in OneDrive emails nobody', 'admin', $q$do $d$
declare n int := (select count(*) from public.email_outbox);
begin
  perform pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory', 'F1');
  if (select count(*) from public.email_outbox) <> n then raise exception 'an email'; end if;
end $d$$q$, 'ok');
select pg_temp.check('approve_order_files: artwork isn''t a job sheet', 'admin', $q$select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory_artwork', 'F1'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1'])$q$, 'error');
select pg_temp.check('approve_order_files: a job sheet isn''t the artwork', 'admin', $q$select pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'factory_accepted'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'artwork', array['WALK-SHEET'])$q$, 'error');
select pg_temp.check('approve_order_files: a deleted file doesn''t count', 'admin', $q$select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'document', 'F1'); select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'document', 'F1', 'deleted'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1'])$q$, 'error');
select pg_temp.check('approve_order_files: another order''s file doesn''t count', 'admin', $q$select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0001', 'document', 'F1'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1'])$q$, 'error');
select pg_temp.check('approve_order_files: the artwork waits for the job sheet or PI', 'admin', $q$select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory_artwork', 'F1'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'artwork', array['F1'])$q$, 'error');
select pg_temp.check('approve_order_files: not by setting the status alone', 'admin', $q$select pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'factory_accepted'); update public.orders set order_status = 'artwork_approved' where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'error');
select pg_temp.check('approve_order_files: keeps the file and who approved it, in the history too', 'admin', $q$do $d$ begin
  perform pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'document', 'F1');
  perform pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'document', 'F2');
  perform public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1']);
  if (select order_status from public.orders where id = '0000ace5-0000-4000-8000-0000000d0002') <> 'factory_accepted' then raise exception 'not accepted'; end if;
  if not exists (select 1 from public.order_approvals where order_id = '0000ace5-0000-4000-8000-0000000d0002' and step = 'document' and item_id = 'F1' and approved_by = auth.uid()) then raise exception 'not kept'; end if;
  if not exists (select 1 from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0002' and changes -> 'pi_approved' ->> 'to' = 'F1.pdf') then raise exception 'not in the history'; end if;
  if jsonb_array_length(public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002') -> 'document' -> 'files') <> 2 then raise exception 'files not listed'; end if;
  perform pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'artwork_approved');
  if not exists (select 1 from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0002' and changes -> 'artwork_approved' ->> 'to' = 'WALK-ART.pdf') then raise exception 'artwork not in the history'; end if;
end $d$$q$, 'ok');
select pg_temp.check('approve_order_files: several artwork files together, each kept, and in the history', 'admin', $q$do $d$ begin
  perform pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'factory_accepted');
  perform pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory_artwork', 'A' || n) from generate_series(1, 3) n;
  perform public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'artwork', array['A3', 'A1', 'A1']);
  if (select array_agg(item_id order by item_id) from public.order_approvals where order_id = '0000ace5-0000-4000-8000-0000000d0002' and step = 'artwork') is distinct from array['A1', 'A3'] then raise exception 'not both kept'; end if;
  if jsonb_array_length(public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002') -> 'artwork' -> 'approved' -> 'files') <> 2 then raise exception 'not both shown'; end if;
  if not exists (select 1 from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0002' and changes -> 'artwork_approved' ->> 'to' = 'A1.pdf, A3.pdf') then raise exception 'not in the history'; end if;
end $d$$q$, 'ok');
select pg_temp.check('approve_order_files: ' || what, 'admin', format($q$select pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'factory_accepted'); select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'factory_artwork', 'A1'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'artwork', %s)$q$, ids), 'error')
from (values ('not when one of the files isn''t there', $q$array['A1', 'NOT-THERE']$q$), ('not with none', $q$'{}'$q$), ('not with nothing said', 'null')) v(what, ids);
select pg_temp.check('approve_order_files: only one job sheet or PI', 'admin', $q$select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'document', 'F1'); select pg_temp.add_file('0000ace5-0000-4000-8000-0000000d0002', 'document', 'F2'); select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['F1', 'F2'])$q$, 'error');
select pg_temp.check('approve_order_files: stepping back means approving again', 'admin', $q$do $d$ begin
  perform pg_temp.walk_order('0000ace5-0000-4000-8000-0000000d0002', 'artwork_approved');
  update public.orders set order_status = 'factory_accepted' where id = '0000ace5-0000-4000-8000-0000000d0002';
  if (select array_agg(step) from public.order_approvals where order_id = '0000ace5-0000-4000-8000-0000000d0002') is distinct from array['document'] then raise exception 'one step back should keep the job sheet only'; end if;
  update public.orders set order_status = 'sent_to_factory' where id = '0000ace5-0000-4000-8000-0000000d0002';
  if exists (select 1 from public.order_approvals where order_id = '0000ace5-0000-4000-8000-0000000d0002') then raise exception 'still approved'; end if;
end $d$$q$, 'ok');
select pg_temp.check('approve_order_files: admins only', w, $q$select public.approve_order_files('0000ace5-0000-4000-8000-0000000d0002', 'document', array['x'])$q$, 'denied') from unnest(array['anon', 'factory_b', 'club', 'dealer', 'marketing', 'designer', 'athlete']) w;
select pg_temp.check('order_approvals_state: admins and the order''s factory only', w, $q$select public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002')$q$, 'denied') from unnest(array['anon', 'factory', 'club', 'dealer', 'marketing', 'designer', 'athlete']) w;
-- Two approvals, kept for the checks below, then taken away.
insert into public.order_approvals (order_id, step, item_id, file_name, approved_by_name) values ('0000ace5-0000-4000-8000-0000000d0002', 'document', 'F1', 'PI.pdf', 'Access Admin');
select pg_temp.check('order_approvals_state: the factory sees its PI is approved, but not by whom', 'factory_b', $q$select count(*) from (select public.order_approvals_state('0000ace5-0000-4000-8000-0000000d0002') s) x where s ->> 'document_name' = 'pi' and s -> 'document' -> 'approved' -> 'files' -> 0 ->> 'name' = 'PI.pdf' and s -> 'document' -> 'approved' ->> 'by' is null$q$, '1');
select pg_temp.check('order_approvals: admin reads them', 'admin', $q$select count(*) from public.order_approvals where order_id = '0000ace5-0000-4000-8000-0000000d0002'$q$, '1');
select pg_temp.check('order_approvals: ' || w || ' sees none', w, $q$select count(*) from public.order_approvals$q$, '0') from unnest(array['factory_b', 'club', 'dealer', 'marketing', 'designer']) w;
select pg_temp.check('order_approvals: nobody adds one directly', 'admin', $q$insert into public.order_approvals (order_id, step, item_id, file_name) values ('0000ace5-0000-4000-8000-0000000d0001', 'document', 'x', 'x')$q$, 'denied');
select pg_temp.check('order_approvals: nobody removes one directly', 'admin', $q$delete from public.order_approvals$q$, 'denied');
delete from public.order_approvals where order_id = '0000ace5-0000-4000-8000-0000000d0002';
select pg_temp.check('factories: a factory can''t change whether it sends a job sheet or a PI', 'factory_b', $q$update public.factories set order_document = 'job_sheet'$q$, 'denied');
select pg_temp.check('factories: an admin can', 'admin', $q$with x as (update public.factories set order_document = 'job_sheet' where id = '0000ace5-0000-4000-8000-0000000f0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('organizations: admin can set an address with its recipient and phone', 'admin', $q$with x as (update public.organizations set recipient_name = 'Kai Test', recipient_phone = '+1 808 555 0100', address_line1 = '1 Test Street', city = 'Honolulu', postal_code = '96815' where id = '0000ace5-0000-4000-8000-0000000b0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('organizations: an address needs a recipient', 'admin', $q$update public.organizations set recipient_phone = '+1 808 555 0100', address_line1 = '1 Test Street' where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, 'error');
select pg_temp.check('organizations: an address needs a phone', 'admin', $q$update public.organizations set recipient_name = 'Kai Test', city = 'Honolulu' where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, 'error');
select pg_temp.check('organizations: a club changes only its own organization''s address', 'club', $q$with x as (update public.organizations set recipient_name = 'Kai', recipient_phone = '1', address_line1 = '1 Beach', city = 'Elsewhere', country = 'US' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('orders: moving, removing and choosing the factory sets the order''s status', 'admin', $q$select pg_temp.assign_around()$q$, '1111');
select pg_temp.check('orders: admin can archive a shipped order', 'admin', $q$with x as (update public.orders set archived_at = now() where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('orders: only shipped orders can be archived', 'admin', $q$update public.orders set archived_at = now() where id = '0000ace5-0000-4000-8000-0000000d0002'$q$, 'error');
select pg_temp.check('orders: an archived order''s status can''t change', 'admin', $q$update public.orders set archived_at = now() where id = '0000ace5-0000-4000-8000-0000000d0001'; update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: admin can unarchive, then change it', 'admin', $q$update public.orders set archived_at = now() where id = '0000ace5-0000-4000-8000-0000000d0001'; update public.orders set archived_at = null where id = '0000ace5-0000-4000-8000-0000000d0001'; update public.orders set order_status = 'in_production' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'ok');
select pg_temp.check('orders: factory can''t archive', 'factory', $q$update public.orders set archived_at = now() where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('orders: club can''t archive', 'club', $q$with x as (update public.orders set archived_at = now() returning 1) select count(*) from x$q$, '0');

-- Order lines: a factory sees its own orders' lines, read only.
select pg_temp.check('order_items: factory sees only its orders'' lines', 'factory', $q$select count(*) from public.order_items where id in ('0000ace5-0000-4000-8000-0000000c0001', '0000ace5-0000-4000-8000-0000000c0002')$q$, '1');
select pg_temp.check('order_items: factory sees no other lines', 'factory', $q$select count(*) from public.order_items oi where not exists (select 1 from public.orders o where o.id = oi.order_id)$q$, '0');
select pg_temp.check('order_items: factory can''t change quantities', 'factory', $q$with x as (update public.order_items set quantity = 99 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order_items: factory can''t add lines', 'factory', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'S', 1)$q$, 'denied');
select pg_temp.check('order_items: factory can''t remove lines', 'factory', $q$with x as (delete from public.order_items returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order_items: unlinked club sees nothing', 'club_b', $q$select count(*) from public.order_items$q$, '0');
select pg_temp.check('order_items: sees nothing', 'anon', $q$select count(*) from public.order_items$q$, '0');
select pg_temp.check('order_items: admin can add lines', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'S', 1)$q$, 'ok');
select pg_temp.check('order_items: admin can add the same item and size once per custom name', 'admin', $q$insert into public.order_items (order_id, item_id, size, custom_name, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', 'ANA', 1), ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', 'BEA', 1), ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', null, 1)$q$, 'ok');
select pg_temp.check('order_items: the same item, size and custom name twice is refused', 'admin', $q$insert into public.order_items (order_id, item_id, size, custom_name, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', 'ANA', 1), ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', 'ANA', 1)$q$, 'error');
select pg_temp.check('order_items: the same item and size twice without a name is refused', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', 1), ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', 1)$q$, 'error');
select pg_temp.check('order_items: a custom name with spaces around it is refused', 'admin', $q$insert into public.order_items (order_id, item_id, size, custom_name, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', ' ANA', 1)$q$, 'error');
select pg_temp.check('order_items: a custom name change is in the order history', 'admin', $q$insert into public.order_items (order_id, item_id, size, custom_name, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XS', 'ANA', 1);
    update public.order_items set custom_name = 'BEA' where order_id = '0000ace5-0000-4000-8000-0000000d0001' and size = 'XS' and custom_name = 'ANA';
    select case when exists (select 1 from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0001' and action = 'item_changed'
                             and changes->'custom_name' = '{"from": "ANA", "to": "BEA"}'::jsonb) then 1 else 1 / (random() * 0)::int end$q$, 'ok');
select pg_temp.check('order_items: factory can''t change custom names', 'factory', $q$with x as (update public.order_items set custom_name = 'X' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order_items: club can''t change custom names', 'club', $q$with x as (update public.order_items set custom_name = 'X' returning 1) select count(*) from x$q$, '0');

-- Items: a factory sees only the items on its orders; only admins change them.
select pg_temp.check('items: factory sees items on its orders', 'factory', $q$select count(*) from public.items where id = '0000ace5-0000-4000-8000-0000000e0001'$q$, '1');
select pg_temp.check('items: factory doesn''t see other items', 'factory', $q$select count(*) from public.items where id = '0000ace5-0000-4000-8000-0000000e0002'$q$, '0');
select pg_temp.check('items: factory can''t change', 'factory', $q$with x as (update public.items set name = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('items: unlinked club sees nothing', 'club_b', $q$select count(*) from public.items$q$, '0');
select pg_temp.check('items: sees nothing', 'anon', $q$select count(*) from public.items$q$, '0');
select pg_temp.check('items: can''t add', 'club', $q$insert into public.items (item_code, name, catalog_item_id, gender) values ('X', 'X', '0000ace5-0000-4000-8000-0000000e0002', 'women')$q$, 'denied');
select pg_temp.check('items: admin can rename', 'admin', $q$with x as (update public.items set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000e0001' returning 1) select count(*) from x$q$, '1');

-- Clubs: a club user sees its organization and that organization's orders, lines and items, read only.
select pg_temp.check('organizations: club sees only its own', 'club', $q$select count(*) from public.organizations$q$, '1');
select pg_temp.check('organizations: club can''t rename its own', 'club', $q$with x as (update public.organizations set name = 'x' returning 1) select count(*) from x$q$, 'denied');
select pg_temp.check('orders: club sees only its organization''s', 'club', $q$select count(*) from public.orders where organization_id is distinct from '0000ace5-0000-4000-8000-0000000b0001'$q$, '0');
select pg_temp.check('orders: club sees its order', 'club', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '1');
select pg_temp.check('orders: club reads the delivery details of its order', 'club', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' and delivery_name = 'Access Test'$q$, '1');
select pg_temp.check('orders: club can''t change the delivery details', 'club', $q$with x as (update public.orders set delivery_name = 'X' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('orders: club can''t change its order', 'club', $q$with x as (update public.orders set order_status = 'shipped' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('orders: club can''t delete its order', 'club', $q$with x as (delete from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order_items: club sees only its orders'' lines', 'club', $q$select count(*) from public.order_items where id in ('0000ace5-0000-4000-8000-0000000c0001', '0000ace5-0000-4000-8000-0000000c0002')$q$, '1');
select pg_temp.check('order_items: club can''t change quantities', 'club', $q$with x as (update public.order_items set quantity = 99 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order_items: club can''t add lines', 'club', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'S', 1)$q$, 'denied');
select pg_temp.check('items: club sees items on its orders', 'club', $q$select count(*) from public.items where id = '0000ace5-0000-4000-8000-0000000e0001'$q$, '1');
select pg_temp.check('items: club doesn''t see other items', 'club', $q$select count(*) from public.items where id = '0000ace5-0000-4000-8000-0000000e0002'$q$, '0');
select pg_temp.check('order_events: club sees no order history', 'club', $q$select count(*) from public.order_events$q$, '0');

-- Factories: a factory user sees only their own factory, read only.
select pg_temp.check('factories: factory sees only its own', 'factory', $q$select count(*) from public.factories$q$, '1');
select pg_temp.check('factories: factory changes its own description and address', 'factory', $q$with x as (update public.factories set description = 'We sew', recipient_name = 'Wen', recipient_phone = '1', address_line1 = '1 Road', city = 'Shenzhen', country = 'CN' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('factories: factory can''t rename its factory', 'factory', $q$update public.factories set name = 'x' where id = '0000ace5-0000-4000-8000-0000000f0001'$q$, 'denied');
select pg_temp.check('factories: factory can''t change another factory', 'factory', $q$with x as (update public.factories set description = 'x' where id = '0000ace5-0000-4000-8000-0000000f0002' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('factories: a club can''t change a factory', 'club', $q$with x as (update public.factories set description = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('factories: sees nothing', 'club', $q$select count(*) from public.factories$q$, '0');
select pg_temp.check('factories: sees nothing', 'anon', $q$select count(*) from public.factories$q$, '0');
select pg_temp.check('factories: can''t add', 'factory', $q$insert into public.factories (name) values ('x')$q$, 'denied');
-- Adding a factory with its person, adding people, and users linked to their contact.
select pg_temp.check('add_factory: admin adds a factory with its person, who gets its emails', 'admin', $q$do $d$ declare r jsonb; begin
  r := public.add_factory('Access test factory C', 'China', '', '{"recipient_name":"Li","recipient_phone":"1","address_line1":"1 Road","city":"X"}', '{"first_name":"Li","last_name":"Wei","email":"li@access-test.invalid","phone":""}');
  if not (select is_default from public.factory_contacts where factory_id = (r->>'factory_id')::uuid and contact_id = (r->>'contact_id')::uuid) then raise exception 'not the default'; end if;
  if (select city from public.factories where id = (r->>'factory_id')::uuid) <> 'X' then raise exception 'no address'; end if;
end $d$$q$, 'ok');
select pg_temp.check('add_factory: an address needs its recipient and phone', 'admin', $q$select public.add_factory('Access test factory D', '', '', '{"address_line1":"1 Road"}', null)$q$, 'error');
select pg_temp.check('add_factory: a factory user can''t', 'factory', $q$select public.add_factory('x', '', '', null, null)$q$, 'denied');
select pg_temp.check('add_factory: Marketing can''t', 'marketing', $q$select public.add_factory('x', '', '', null, null)$q$, 'denied');
select pg_temp.check('add_factory_person: someone with the same email is linked, not added again', 'admin', $q$do $d$ declare a uuid; b uuid; begin
  a := public.add_factory_person('0000ace5-0000-4000-8000-0000000f0001', 'Sam', 'Same', 'same@access-test.invalid', '');
  b := public.add_factory_person('0000ace5-0000-4000-8000-0000000f0002', 'Sam', 'Same', 'SAME@access-test.invalid', '');
  if a <> b then raise exception 'added twice'; end if;
end $d$$q$, 'ok');
select pg_temp.check('add_factory_person: works without an email, never linking to someone else without one', 'admin', $q$do $d$ declare a uuid; b uuid; begin
  a := public.add_factory_person('0000ace5-0000-4000-8000-0000000f0001', 'No', 'Email', '', '');
  b := public.add_factory_person('0000ace5-0000-4000-8000-0000000f0001', 'No', 'Email', null, '');
  if a = b or (select count(*) from public.contacts where id in (a, b) and email is null) <> 2 then raise exception 'wrong'; end if;
end $d$$q$, 'ok');
select pg_temp.check('add_factory_person: a typed email must be a real one', 'admin', $q$select public.add_factory_person('0000ace5-0000-4000-8000-0000000f0001', 'a', 'b', 'nope', '')$q$, 'error');
select pg_temp.check('add_organization_person: still needs an email', 'admin', $q$select public.add_organization_person('0000ace5-0000-4000-8000-0000000b0001', 'a', 'b', '', '')$q$, 'error');
select pg_temp.check('add_factory_person: a factory user can''t', 'factory', $q$select public.add_factory_person('0000ace5-0000-4000-8000-0000000f0001', 'a', 'b', 'c@access-test.invalid', '')$q$, 'denied');
select pg_temp.check('users: a factory user is linked to one of its factory''s people', 'admin', $q$do $d$ declare c uuid; begin
  c := public.add_factory_person('0000ace5-0000-4000-8000-0000000f0001', 'Fay', 'Factory', 'fay@access-test.invalid', '');
  update public.profiles set contact_id = c where id = pg_temp.user_id('factory');
  if (select contact_id from public.profiles where id = pg_temp.user_id('factory')) <> c then raise exception 'not linked'; end if;
end $d$$q$, 'ok');
select pg_temp.check('users: not to another factory''s person', 'admin', $q$do $d$ declare c uuid; begin
  c := public.add_factory_person('0000ace5-0000-4000-8000-0000000f0002', 'Bo', 'Other', 'bo@access-test.invalid', '');
  update public.profiles set contact_id = c where id = pg_temp.user_id('factory');
end $d$$q$, 'error');
select pg_temp.check('users: nobody links themselves', 'factory', $q$with x as (update public.profiles set contact_id = null where id = auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('add_organization: admin adds an organization with its person, who gets its emails', 'admin', $q$do $d$ declare r jsonb; begin
  r := public.add_organization('Access test org C', '{"recipient_name":"Kai","recipient_phone":"1","address_line1":"1 Beach","city":"Kona","country":"US"}', '{"first_name":"Kai","last_name":"Test","email":"kai@access-test.invalid","phone":""}');
  if not (select is_default from public.organization_contacts where organization_id = (r->>'organization_id')::uuid and contact_id = (r->>'contact_id')::uuid) then raise exception 'not the default'; end if;
end $d$$q$, 'ok');
select pg_temp.check('add_organization: the same name twice is refused', 'admin', $q$select public.add_organization('Access test organization', null, null)$q$, 'error');
select pg_temp.check('add_organization: a club user can''t', 'club', $q$select public.add_organization('x', null, null)$q$, 'denied');
select pg_temp.check('add_organization: Marketing can''t', 'marketing', $q$select public.add_organization('x', null, null)$q$, 'denied');
select pg_temp.check('add_organization_person: a club user can''t', 'club', $q$select public.add_organization_person('0000ace5-0000-4000-8000-0000000b0001', 'a', 'b', 'c@access-test.invalid', '')$q$, 'denied');
select pg_temp.check('users: a club user is linked to one of its organization''s people', 'admin', $q$do $d$ declare c uuid; begin
  c := public.add_organization_person('0000ace5-0000-4000-8000-0000000b0001', 'Cal', 'Club', 'cal@access-test.invalid', '');
  update public.profiles set contact_id = c where id = pg_temp.user_id('club');
  if (select contact_id from public.profiles where id = pg_temp.user_id('club')) <> c then raise exception 'not linked'; end if;
end $d$$q$, 'ok');

-- Profiles: users see their own; only admins see everyone and change roles, factories and first names.
select pg_temp.check('profiles: sees only their own', 'club', $q$select count(*) from public.profiles$q$, '1');
select pg_temp.check('profiles: sees only their own', 'factory', $q$select count(*) from public.profiles$q$, '1');
select pg_temp.check('profiles: sees nothing', 'anon', $q$select count(*) from public.profiles$q$, '0');
select pg_temp.check('profiles: admin sees the test users', 'admin', $q$select count(*) from public.profiles where email like '%@access-test.invalid'$q$, '9');
select pg_temp.check('profiles: can''t make themselves admin', 'club', $q$with x as (update public.profiles set role = 'admin' where id = auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('profiles: factory can''t switch to another factory', 'factory', $q$with x as (update public.profiles set factory_id = '0000ace5-0000-4000-8000-0000000f0002' where id = auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('profiles: club can''t switch to another organization', 'club', $q$with x as (update public.profiles set organization_id = null where id = auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('profiles: can''t change their first name', 'club', $q$with x as (update public.profiles set first_name = 'X' where id = auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('profiles: can''t change their last name', 'club', $q$with x as (update public.profiles set last_name = 'X' where id = auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('profiles: can''t change their email', 'admin', $q$update public.profiles set email = 'x@y.co' where id = auth.uid()$q$, 'denied');
select pg_temp.check('profiles: can''t add', 'club', $q$insert into public.profiles (id, email) values (gen_random_uuid(), 'x@y.co')$q$, 'denied');
select pg_temp.check('profiles: admin can change a role', 'admin', $q$with x as (update public.profiles set role = 'factory' where id = '0000ace5-0000-4000-8000-000000000004' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('profiles: admin can set a first name', 'admin', $q$with x as (update public.profiles set first_name = 'Test' where id = '0000ace5-0000-4000-8000-000000000004' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('profiles: admin can set a last name', 'admin', $q$with x as (update public.profiles set last_name = 'Test' where id = '0000ace5-0000-4000-8000-000000000004' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('profiles: an unknown level is refused', 'admin', $q$update public.profiles set role = 'superuser' where id = '0000ace5-0000-4000-8000-000000000004'$q$, 'error');

-- Scrapbooks: each user sees and changes only their own.
select pg_temp.check('scrapbooks: sees only their own', 'club', $q$select count(*) from public.scrapbooks$q$, '1');
select pg_temp.check('scrapbooks: sees only their own', 'club_b', $q$select count(*) from public.scrapbooks$q$, '1');
select pg_temp.check('scrapbooks: admin sees only their own too', 'admin', $q$select count(*) from public.scrapbooks where user_id <> auth.uid()$q$, '0');
select pg_temp.check('scrapbooks: can''t change someone else''s', 'club', $q$with x as (update public.scrapbooks set body = 'x' where user_id = '0000ace5-0000-4000-8000-000000000006' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('scrapbooks: can''t write in someone else''s name', 'admin', $q$insert into public.scrapbooks (user_id, body) values ('0000ace5-0000-4000-8000-000000000004', 'x')$q$, 'denied');
select pg_temp.check('scrapbooks: can write their own', 'factory', $q$insert into public.scrapbooks (user_id, body) values (auth.uid(), 'x')$q$, 'ok');
select pg_temp.check('scrapbooks: sees nothing', 'anon', $q$select count(*) from public.scrapbooks$q$, '0');

-- Note dismissals: each user hides notes only for themselves.
select pg_temp.check('note_dismissals: can hide a note for themselves', 'admin', $q$insert into public.note_dismissals (note_id) values ('0000ace5-0000-4000-8000-0000000b0005')$q$, 'ok');
select pg_temp.check('note_dismissals: can''t hide a note for someone else', 'admin', $q$insert into public.note_dismissals (note_id, user_id) values ('0000ace5-0000-4000-8000-0000000b0005', '0000ace5-0000-4000-8000-000000000004')$q$, 'denied');

-- Functions.
select pg_temp.check('order_entry_items: a club can list items', 'club', $q$select (count(*) > 0)::int from public.order_entry_items()$q$, '1');
select pg_temp.check('order_entry_items: the public can''t list items', 'anon', $q$select count(*) from public.order_entry_items()$q$, 'denied');
select pg_temp.check('submit_order_request: a club can send', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}]', '')$q$, 'ok');
select pg_temp.check('submit_order_request: an admin can send', 'admin',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}]', '')$q$, 'ok');
select pg_temp.check('submit_order_request: the public can''t send', 'anon',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}]', '')$q$, 'denied');
select pg_temp.check('submit_order_request: factories are refused', 'factory',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}]', '')$q$, 'denied');
select pg_temp.check('submit_order_request: refuses unknown items', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-000000000000", "size": "M", "quantity": 2}]', '')$q$, 'error');

-- Puts test item X in the first priced group (moving it to that group's style, which then allows any size); returns 1 when its gender got the
-- group too.
create function pg_temp.give_price_group() returns int language plpgsql as $f$
begin
  update public.catalog_items c set style_id = g.style_id, price_group_id = g.id
    from (select id, style_id from public.price_groups where exists (select 1 from public.price_tiers t where t.price_group_id = price_groups.id) order by name limit 1) g
    where c.id = '0000ace5-0000-4000-8000-0000000e0001';
  -- Whatever sizes that style comes in, the checks order it in any size.
  update public.styles s set sizes = '{}' from public.catalog_items c where c.id = '0000ace5-0000-4000-8000-0000000e0001' and s.id = c.style_id;
  return (select count(*) from public.items i join public.catalog_items c on c.id = i.catalog_item_id
    where i.id = '0000ace5-0000-4000-8000-0000000e0001' and i.price_group_id = c.price_group_id and c.price_group_id is not null);
end;
$f$;

-- Prices: admins change them; clubs read them to see the price when ordering; nobody else sees them.
select pg_temp.check('prices: admins change a price', 'admin', $q$with x as (update public.price_tiers set unit_price = unit_price + 1 returning 1) select (count(*) > 0)::int from x$q$, '1');
select pg_temp.check('prices: admins add a style', 'admin', $q$with x as (insert into public.styles (name) values ('Access test style 2') returning 1) select count(*) from x$q$, '1');
select pg_temp.check('prices: admins add a price group, named and numbered from its style', 'admin', $q$with x as (insert into public.price_groups (style_id, number, name) values ('0000ace5-0000-4000-8000-0000000e5001', 1, 'x') returning name, min_quantity) select (name = 'Access test style · Group 1' and min_quantity = 11)::int from x$q$, '1');
select pg_temp.check('prices: admins add an item to a style', 'admin', $q$with x as (insert into public.catalog_items (name, style_id) values ('Access test item Z', '0000ace5-0000-4000-8000-0000000e5001') returning 1) select count(*) from x$q$, '1');
select pg_temp.check('prices: an item can''t take another style''s price group', 'admin', $q$update public.catalog_items set price_group_id = (select id from public.price_groups where style_id <> '0000ace5-0000-4000-8000-0000000e5001' limit 1) where id = '0000ace5-0000-4000-8000-0000000e0001'$q$, 'error');
select pg_temp.check('items: a gender is named from its item', 'admin', $q$select (name = 'Access test item X · Men')::int from public.items where id = '0000ace5-0000-4000-8000-0000000e0001'$q$, '1');
select pg_temp.check('items: everyone signed in reads styles and items', 'factory', $q$select ((select count(*) from public.styles where id = '0000ace5-0000-4000-8000-0000000e5001') + (select count(*) from public.catalog_items where style_id = '0000ace5-0000-4000-8000-0000000e5001'))::text$q$, '3');
select pg_temp.check('items: visitors can''t read styles', 'anon', $q$select count(*) from public.styles$q$, 'denied');
select pg_temp.check('items: visitors can''t read items', 'anon', $q$select count(*) from public.catalog_items$q$, 'denied');
select pg_temp.check('items: clubs can''t add a style', 'club', $q$insert into public.styles (name) values ('x')$q$, 'denied');
select pg_temp.check('items: factories can''t add an item', 'factory', $q$insert into public.catalog_items (name, style_id) values ('x', '0000ace5-0000-4000-8000-0000000e5001')$q$, 'denied');
select pg_temp.check('items: marketing can''t rename an item', 'marketing', $q$with x as (update public.catalog_items set name = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('prices: admins change an extra', 'admin', $q$with x as (update public.price_extras set unit_price = 9 where code = 'design' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('prices: clubs read the styles, prices and extras', 'club', $q$select ((select count(*) from public.price_groups) > 0 and (select count(*) from public.price_tiers) > 0 and (select count(*) from public.price_extras) = 1)::int$q$, '1');
select pg_temp.check('prices: clubs can''t change a price', 'club', $q$with x as (update public.price_tiers set unit_price = 1 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('prices: clubs can''t add a price group', 'club', $q$insert into public.price_groups (style_id, number, name) values ('0000ace5-0000-4000-8000-0000000e5001', 9, 'x')$q$, 'denied');
select pg_temp.check('prices: clubs can''t change an extra', 'club', $q$with x as (update public.price_extras set unit_price = 0 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('prices: factories see none', 'factory', $q$select (select count(*) from public.price_groups) + (select count(*) from public.price_tiers) + (select count(*) from public.price_extras)$q$, '0');
select pg_temp.check('prices: factories can''t change a price', 'factory', $q$with x as (update public.price_tiers set unit_price = 1 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('prices: visitors can''t see them', 'anon', $q$select count(*) from public.price_tiers$q$, 'denied');
select pg_temp.check('prices: an item''s price group is kept with it and its genders', 'admin', $q$select pg_temp.give_price_group()$q$, '1');

-- Add-ons belong to a style (style_addons migration): a request keeps the ticked ones (not an automatic or unknown
-- one), its order too, and its price charges them on that style's pieces only. Returns 1s for each of those.
create function pg_temp.request_addons() returns text language plpgsql as $f$
declare
  fluro uuid;
  named uuid;
  other uuid;
  request uuid;
  made uuid;
  st uuid;
begin
  perform pg_temp.give_price_group();
  -- The test item's style, after give_price_group.
  select c.style_id into st from public.items i join public.catalog_items c on c.id = i.catalog_item_id where i.id = '0000ace5-0000-4000-8000-0000000e0001';
  insert into public.style_addons (style_id, label, unit_price, charge, position) values (st, 'Access Fluro', 2, 'piece', 101) returning id into fluro;
  insert into public.style_addons (style_id, label, unit_price, charge, position) values (st, 'Access name', 5, 'named', 102) returning id into named;
  insert into public.style_addons (style_id, label, unit_price, charge)
    values ((select id from public.styles where id <> st limit 1), 'Access patch', 40, 'order') returning id into other;
  perform public.submit_order_request('Club', 'Name', 'options@access-test.invalid', '', '', '',
    '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2, "custom_name": "ANA"}]', '',
    array[fluro, named, other, gen_random_uuid()]);
  select id into request from public.order_requests where email = 'options@access-test.invalid';
  made := public.convert_order_request(request, 'ACCESS_OPTIONS');
  return format('%s%s%s%s',
    (select (addon_ids @> array[fluro, other] and cardinality(addon_ids) = 2)::int from public.order_requests where id = request),
    (select (addon_ids @> array[fluro, other] and cardinality(addon_ids) = 2)::int from public.orders where id = made),
    -- Fluro and the name print on the 2 pieces of their style; the other style's patch not at all.
    (select (jsonb_path_query_array(quote, '$.extras[*].code') = jsonb_build_array(fluro, named)
       and (quote #>> '{extras,0,total}')::numeric = 4)::int from public.order_requests where id = request),
    (select count(*) from public.order_events where order_id = made and action = 'created' and changes #> '{add_ons,to}' ? (select s.name || ': Access Fluro' from public.styles s where s.id = st)));
end;
$f$;
select pg_temp.check('add-ons: a request keeps the ticked ones, its order too, priced on their style only, in the history', 'admin', $q$select pg_temp.request_addons()$q$, '1111');
select pg_temp.check('add-ons: admins add one to a style', 'admin', $q$insert into public.style_addons (style_id, label, unit_price) values ('0000ace5-0000-4000-8000-0000000e5001', 'x', 1)$q$, 'ok');
select pg_temp.check('add-ons: a charge is a piece, an order or a named piece', 'admin', $q$insert into public.style_addons (style_id, label, unit_price, charge) values ('0000ace5-0000-4000-8000-0000000e5001', 'x', 1, 'year')$q$, 'error');
select pg_temp.check('add-ons: clubs read them, with prices', 'club', $q$select (count(*) > 0)::int from public.style_addons where unit_price is not null$q$, '1');
select pg_temp.check('add-ons: clubs can''t add one', 'club', $q$insert into public.style_addons (style_id, label, unit_price) values ('0000ace5-0000-4000-8000-0000000e5001', 'x', 1)$q$, 'denied');
select pg_temp.check('add-ons: clubs can''t change a price', 'club', $q$with x as (update public.style_addons set unit_price = 0 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('add-ons: factories don''t see their prices', 'factory', $q$select count(*) from public.style_addons$q$, '0');
select pg_temp.check('add-ons: factories read their names', 'factory', $q$select (count(*) > 0)::int from public.addon_names()$q$, '1');
select pg_temp.check('add-ons: marketing can''t remove one', 'marketing', $q$with x as (delete from public.style_addons returning 1) select count(*) from x$q$, '0');
select pg_temp.check('add-ons: visitors can''t read them', 'anon', $q$select count(*) from public.style_addons$q$, 'denied');
select pg_temp.check('add-ons: visitors can''t read their names', 'anon', $q$select count(*) from public.addon_names()$q$, 'denied');

-- Tiers belong to a style: its minimum is where its first tier starts, a moved tier moves its prices, and a price can
-- only sit in its own style's tiers. Returns 1s for each of those.
create function pg_temp.style_tiers() returns text language plpgsql as $f$
declare
  st uuid := '0000ace5-0000-4000-8000-0000000e5001';
  grp uuid;
  tier uuid;
  other int;
begin
  insert into public.price_groups (style_id, name) values (st, 'x') returning id into grp;
  insert into public.style_tiers (style_id, min_quantity) values (st, 7) returning id into tier;
  insert into public.price_tiers (price_group_id, style_tier_id, min_quantity, unit_price) values (grp, tier, 1, 5);
  update public.style_tiers set min_quantity = 8 where id = tier;
  begin
    insert into public.price_tiers (price_group_id, style_tier_id, min_quantity, unit_price)
    values ((select id from public.price_groups where style_id <> st limit 1), tier, 8, 5);
    other := 0;
  exception when others then other := 1;
  end;
  return format('%s%s%s',
    (select (min_quantity = 8)::int from public.styles where id = st),
    (select (min_quantity = 8)::int from public.price_tiers where style_tier_id = tier),
    other);
end;
$f$;
select pg_temp.check('prices: a style''s tiers set its minimum and carry its prices', 'admin', $q$select pg_temp.style_tiers()$q$, '111');
select pg_temp.check('prices: clubs read the styles'' tiers', 'club', $q$select (count(*) > 0)::int from public.style_tiers$q$, '1');
select pg_temp.check('prices: clubs can''t add a tier', 'club', $q$insert into public.style_tiers (style_id, min_quantity) values ('0000ace5-0000-4000-8000-0000000e5001', 3)$q$, 'denied');
select pg_temp.check('prices: factories don''t see the tiers', 'factory', $q$select count(*) from public.style_tiers$q$, '0');
select pg_temp.check('prices: marketing can''t move a tier', 'marketing', $q$with x as (update public.style_tiers set min_quantity = 2 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('prices: visitors can''t see the tiers', 'anon', $q$select count(*) from public.style_tiers$q$, 'denied');

-- Price history: every change is recorded with who made it; admins read it; nobody writes it through the API.
create function pg_temp.price_history() returns text language plpgsql as $f$
declare
  before int := (select count(*) from public.price_events);
begin
  update public.price_tiers set unit_price = unit_price + 1 where id = (select id from public.price_tiers order by min_quantity, id limit 1);
  update public.price_extras set unit_price = unit_price where code = 'design';
  return format('%s%s', (select count(*) from public.price_events) - before,
    (select count(*) from public.price_events where kind = 'tier' and changed_by = (select auth.uid()) and changed_by_name is not null and changes ? 'unit_price'));
end;
$f$;
select pg_temp.check('price history: a changed price is recorded with who changed it, an unchanged one isn''t', 'admin', $q$select pg_temp.price_history()$q$, '11');
select pg_temp.check('price history: admins can''t write it', 'admin', $q$insert into public.price_events (kind, subject, action) values ('style', 'x', 'created')$q$, 'denied');
select pg_temp.check('price history: admins can''t change it', 'admin', $q$with x as (update public.price_events set subject = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('price history: clubs don''t see it', 'club', $q$select count(*) from public.price_events$q$, '0');
select pg_temp.check('price history: factories don''t see it', 'factory', $q$select count(*) from public.price_events$q$, '0');
select pg_temp.check('price history: visitors can''t see it', 'anon', $q$select count(*) from public.price_events$q$, 'denied');

-- Saved prices: a request is priced when it arrives, its order keeps that price, admins price an order again and
-- set its shipping, and each change shows in the order's history. Returns 1s for each of those.
create function pg_temp.order_price_flow() returns text language plpgsql as $f$
declare
  request uuid;
  made uuid;
begin
  perform pg_temp.give_price_group();
  perform public.submit_order_request('Club', 'Name', 'prices@access-test.invalid', '', '', '',
    '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 12}]', '', '{}');
  select id into request from public.order_requests where email = 'prices@access-test.invalid';
  made := public.convert_order_request(request, 'ACCESS_PRICES');
  perform public.price_order('0000ace5-0000-4000-8000-0000000d0001');
  update public.order_prices set shipping_cost = 10 where order_id = '0000ace5-0000-4000-8000-0000000d0001';
  return format('%s%s%s%s',
    (select ((quote->>'total')::numeric > 0)::int from public.order_requests where id = request),
    (select count(*) from public.order_prices p join public.order_requests r on r.id = request where p.order_id = made and p.subtotal = (r.quote->>'total')::numeric),
    (select count(*) from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001' and quote is not null and shipping_cost = 10),
    (select count(*) from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0001' and changes ? 'shipping_cost'));
end;
$f$;
select pg_temp.check('order prices: requests are priced, orders keep it, admins reprice and add shipping, with history', 'admin', $q$select pg_temp.order_price_flow()$q$, '1111');
select pg_temp.check('order prices: clubs can''t price an order', 'club', $q$select public.price_order('0000ace5-0000-4000-8000-0000000d0001')$q$, 'denied');
select pg_temp.check('order prices: factories can''t price an order', 'factory', $q$select public.price_order('0000ace5-0000-4000-8000-0000000d0001')$q$, 'denied');
select pg_temp.check('order prices: visitors can''t price an order', 'anon', $q$select public.price_order('0000ace5-0000-4000-8000-0000000d0001')$q$, 'denied');

-- Currencies: an HKD organization's request is priced from the HKD list; pricing its order again moves the order to
-- HKD, clears its USD shipping, and the history says so. Returns 1s for each of those.
create function pg_temp.currency_flow() returns text language plpgsql as $f$
declare
  request uuid;
begin
  perform pg_temp.give_price_group();
  update public.price_tiers set unit_price_hkd = unit_price * 8
    where price_group_id = (select price_group_id from public.items where id = '0000ace5-0000-4000-8000-0000000e0001');
  -- Priced in USD first, with shipping, then the organization moves to HKD.
  perform public.price_order('0000ace5-0000-4000-8000-0000000d0001');
  update public.order_prices set shipping_cost = 10 where order_id = '0000ace5-0000-4000-8000-0000000d0001';
  update public.organizations set currency = 'HKD' where id = '0000ace5-0000-4000-8000-0000000b0001';
  perform public.submit_order_request('Access test organization', 'Name', 'hkd@access-test.invalid', '', '', '',
    '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 12}]', '', '{}');
  select id into request from public.order_requests where email = 'hkd@access-test.invalid';
  perform public.price_order('0000ace5-0000-4000-8000-0000000d0001');
  return format('%s%s%s%s',
    (select (currency = 'HKD' and quote->>'currency' = 'HKD' and (quote->>'total')::numeric > 0)::int from public.order_requests where id = request),
    (select (currency = 'HKD' and quote->>'currency' = 'HKD')::int from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001'),
    (select (shipping_cost is null)::int from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001'),
    (select count(*) from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0001' and changes #>> '{currency,to}' = 'HKD' and changes #>> '{currency,from}' = 'USD'));
end;
$f$;
select pg_temp.check('currencies: an HKD organization''s requests and orders are priced in HKD', 'admin', $q$select pg_temp.currency_flow()$q$, '1111');
select pg_temp.check('currencies: a club can''t change its organization''s currency', 'club', $q$update public.organizations set currency = 'HKD' where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, 'denied');
select pg_temp.check('currencies: clubs can''t change an HKD price', 'club', $q$with x as (update public.price_tiers set unit_price_hkd = 1 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('currencies: an organization''s currency is USD or HKD', 'admin', $q$update public.organizations set currency = 'EUR' where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, 'error');
update public.organizations set currency = 'USD' where id = '0000ace5-0000-4000-8000-0000000b0001';
delete from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001';

-- Discounts: admins take a percentage or an amount off; it's worked out from the price, never more than it, kept when
-- the order is priced again, and in the history. Returns 1s for each of those.
create function pg_temp.discount_flow() returns text language plpgsql as $f$
declare
  result text;
begin
  perform pg_temp.give_price_group();
  perform public.price_order('0000ace5-0000-4000-8000-0000000d0001');
  update public.order_prices set discount_percent = 10, discount_reason = 'Loyal club' where order_id = '0000ace5-0000-4000-8000-0000000d0001';
  perform public.price_order('0000ace5-0000-4000-8000-0000000d0001');
  result := format('%s%s',
    (select (discount = round(subtotal / 10, 2) and discount > 0 and discount_reason = 'Loyal club')::int from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001'),
    (select count(*) from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0001' and changes #>> '{discount_percent,to}' = '10.00'));
  update public.order_prices set discount_percent = null, discount_amount = 999999 where order_id = '0000ace5-0000-4000-8000-0000000d0001';
  return result || (select (discount = subtotal)::int from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001');
end;
$f$;
select pg_temp.check('discounts: admins take some off, never more than the price, kept when priced again, with history', 'admin', $q$select pg_temp.discount_flow()$q$, '111');
insert into public.order_prices (order_id, subtotal, discount_percent) values ('0000ace5-0000-4000-8000-0000000d0001', 100, 10);
select pg_temp.check('discounts: a % and an amount together are refused', 'admin', $q$update public.order_prices set discount_percent = 5, discount_amount = 5$q$, 'error');
select pg_temp.check('discounts: a club can''t give itself one', 'club', $q$with x as (update public.order_prices set discount_percent = 50 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('discounts: a club reads its order''s discount', 'club', $q$select count(*) from public.order_prices where discount is not null$q$, '1');
select pg_temp.check('discounts: the factory doesn''t see it', 'factory', $q$select count(*) from public.order_prices where discount is not null$q$, '0');
delete from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001';

-- A saved price on the club's order, which its factory also makes.
insert into public.order_prices (order_id, subtotal, shipping_cost) values ('0000ace5-0000-4000-8000-0000000d0001', 100, 10);
select pg_temp.check('order prices: admins read them', 'admin', $q$select count(*) from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '1');
select pg_temp.check('order prices: a club reads its own order''s price', 'club', $q$select count(*) from public.order_prices where order_id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '1');
select pg_temp.check('order prices: a club can''t change it', 'club', $q$with x as (update public.order_prices set shipping_cost = 0 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order prices: a club can''t add one', 'club', $q$insert into public.order_prices (order_id, subtotal) values ('0000ace5-0000-4000-8000-0000000d0001', 1) on conflict do nothing$q$, 'denied');
select pg_temp.check('order prices: another organization''s club doesn''t see it', 'club_b', $q$select count(*) from public.order_prices$q$, '0');
select pg_temp.check('order prices: the factory making the order doesn''t see it', 'factory', $q$select count(*) from public.order_prices$q$, '0');
select pg_temp.check('order prices: the factory can''t change it', 'factory', $q$with x as (update public.order_prices set shipping_cost = 0 returning 1) select count(*) from x$q$, '0');
select pg_temp.check('order prices: visitors can''t see them', 'anon', $q$select count(*) from public.order_prices$q$, 'denied');

-- The design fee: no design until an admin adds one; then it's charged once, at the amount the admin sets, kept when the
-- order is priced again, until removed. Returns the design row's amount after each step (0 for no design row).
create function pg_temp.design_fee_flow() returns text language plpgsql as $f$
declare
  steps text := '';
  o uuid := '0000ace5-0000-4000-8000-0000000d0001';
begin
  perform pg_temp.give_price_group();
  perform public.price_order(o);
  steps := steps || pg_temp.design_amount(o) || '-';
  perform public.set_order_design_fee(o, 200);
  steps := steps || pg_temp.design_amount(o) || '-';
  perform public.set_order_design_fee(o, 100);
  perform public.price_order(o);
  steps := steps || pg_temp.design_amount(o) || '-';
  perform public.set_order_design_fee(o, null);
  steps := steps || pg_temp.design_amount(o);
  return replace(steps, '-', '');
end;
$f$;
create function pg_temp.design_amount(o uuid) returns int language sql as $f$
  select coalesce((select (e->>'total')::numeric::int from public.order_prices p, jsonb_array_elements(p.quote->'extras') e
                   where p.order_id = o and e->>'code' = 'design'), 0)
$f$;
select pg_temp.check('design fee: none until added, then once at the admin''s amount, kept when priced again, until removed', 'admin', $q$select pg_temp.design_fee_flow()$q$, '02001000');
select pg_temp.check('design fee: clubs can''t change it', 'club', $q$select public.set_order_design_fee('0000ace5-0000-4000-8000-0000000d0001', 0)$q$, 'denied');
select pg_temp.check('design fee: factories can''t change it', 'factory', $q$select public.set_order_design_fee('0000ace5-0000-4000-8000-0000000d0001', 0)$q$, 'denied');
select pg_temp.check('design fee: visitors can''t change it', 'anon', $q$select public.set_order_design_fee('0000ace5-0000-4000-8000-0000000d0001', 0)$q$, 'denied');
select pg_temp.check('design fee: can''t be below 0', 'admin', $q$select public.set_order_design_fee('0000ace5-0000-4000-8000-0000000d0001', -5)$q$, 'error');
-- Custom names: one line per item, size and name; the same name (after trimming) is added up.
select pg_temp.check('submit_order_request: keeps custom names, one line per name', 'admin',
  $q$select public.submit_order_request('Club', 'Name', 'access-names@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 1, "custom_name": "ANA"}, {"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 1, "custom_name": " ANA "}, {"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2, "custom_name": "BEA"}, {"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 3, "custom_name": ""}]', '');
    select case when (select string_agg(coalesce(l.custom_name, '-') || ':' || l.quantity, ',' order by l.custom_name nulls first)
                      from public.order_request_lines l join public.order_requests r on r.id = l.request_id
                      where r.email = 'access-names@example.invalid') = '-:3,ANA:2,BEA:2' then 1 else 1 / (random() * 0)::int end$q$, 'ok');
select pg_temp.check('submit_order_request: refuses a custom name over 40 characters', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 1, "custom_name": "ABCDEFGHIJABCDEFGHIJABCDEFGHIJABCDEFGHIJK"}]', '')$q$, 'error');
select pg_temp.check('convert_order_request: keeps the custom names', 'admin',
  $q$select public.submit_order_request('Club', 'Name', 'access-convert@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "L", "quantity": 2, "custom_name": "KEALOHA"}]', '');
    select public.convert_order_request((select id from public.order_requests where email = 'access-convert@example.invalid'), 'ACCESS_TEST_NAMES');
    select case when (select string_agg(oi.size || ':' || oi.custom_name || ':' || oi.quantity, ',')
                      from public.order_items oi join public.orders o on o.id = oi.order_id
                      where o.margen_order_id = 'ACCESS_TEST_NAMES') = 'L:KEALOHA:2' then 1 else 1 / (random() * 0)::int end$q$, 'ok');
select pg_temp.check('submit_quote_request: the public can send one, a lead that emails admins', 'anon', $q$select pg_temp.quote_makes_lead('')$q$, '11');
select pg_temp.check('submit_quote_request: signed-in users can send one too', 'club_b', $q$select pg_temp.quote_makes_lead('')$q$, '11');
select pg_temp.check('submit_quote_request: bots make no lead', 'anon', $q$select pg_temp.quote_makes_lead('http://spam.invalid')$q$, '0');
select pg_temp.check('submit_quote_request: refuses a request without a message', 'anon', $q$select public.submit_quote_request('Jane', 'Doe', '', 'jane@example.invalid', '', '', ' ', '')$q$, 'error');
select pg_temp.check('submit_quote_request: refuses a bad email', 'anon', $q$select public.submit_quote_request('Jane', 'Doe', '', 'not-an-email', '', '', 'Hi', '')$q$, 'error');
select pg_temp.check('convert_order_request: the public can''t call it', 'anon', $q$select public.convert_order_request('0000ace5-0000-4000-8000-0000000b0006', 'ACCESS_TEST_C')$q$, 'denied');
select pg_temp.check('convert_order_request: non-admins are refused', 'club', $q$select public.convert_order_request('0000ace5-0000-4000-8000-0000000b0006', 'ACCESS_TEST_C')$q$, 'error');
select pg_temp.check('convert_order_request: factories are refused', 'factory', $q$select public.convert_order_request('0000ace5-0000-4000-8000-0000000b0006', 'ACCESS_TEST_C')$q$, 'error');
select pg_temp.check('convert_order_request: admin can convert', 'admin', $q$select public.convert_order_request('0000ace5-0000-4000-8000-0000000b0006', 'ACCESS_TEST_C')$q$, 'ok');
select pg_temp.check('user_last_sign_ins: non-admins get nothing', 'club', $q$select count(*) from public.user_last_sign_ins()$q$, '0');
select pg_temp.check('user_last_sign_ins: the public can''t call it', 'anon', $q$select count(*) from public.user_last_sign_ins()$q$, 'denied');
select pg_temp.check('user_last_sign_ins: admin sees users', 'admin', $q$select (count(*) > 0)::int from public.user_last_sign_ins()$q$, '1');
select pg_temp.check('log_app_error: the public can log an error', 'anon', $q$select public.log_app_error('crash', 'x', '', '#/order', '')$q$, 'ok');
select pg_temp.check('log_app_error: signed-in users can log an error', 'club_b', $q$select public.log_app_error('crash', 'x', '', '#/dashboard', '')$q$, 'ok');

-- Emails: the database queues them for the right people; only admins see them, and only cancel or retry them.
select pg_temp.check('email_outbox: assigned order emails its factory''s default contact', 'admin', $q$select count(*) from public.email_outbox where kind = 'order_assigned' and order_id = '0000ace5-0000-4000-8000-0000000d0001' and contact_id = '0000ace5-0000-4000-8000-0000000f0011' and recipient_email = 'factory-a@access-test.invalid' and status = 'pending'$q$, '1');
select pg_temp.check('email_outbox: a default contact without email is skipped', 'admin', $q$select count(*) from public.email_outbox where kind = 'order_assigned' and order_id = '0000ace5-0000-4000-8000-0000000d0002' and contact_id = '0000ace5-0000-4000-8000-0000000f0012' and status = 'skipped' and recipient_email is null and last_error like '%has no email address.'$q$, '1');
-- Job sheet emails are about an order but go to admins, so they're left out.
select pg_temp.check('email_outbox: only default contacts get order emails', 'admin', $q$select count(*) from public.email_outbox where order_id is not null and kind <> 'job_sheet_added' and (contact_id = '0000ace5-0000-4000-8000-0000000f0013' or recipient_id is not null)$q$, '0');
select pg_temp.check('email_outbox: shipped order emails its organization''s default contact', 'admin', $q$select count(*) from public.email_outbox where kind = 'order_shipped' and order_id = '0000ace5-0000-4000-8000-0000000d0001' and contact_id = '0000ace5-0000-4000-8000-0000000b0002' and recipient_name = 'Access Test' and status = 'pending'$q$, '1');
select pg_temp.check('email_outbox: shipping to an organization without contacts is skipped', 'admin', $q$select pg_temp.ship_to_org_without_contacts()$q$, '1');
-- Emails to contacts: the button only for one who can open the order. The contact of factory A (f0011) or of the test
-- organization (b0002) is given the email address of an account, which may be disabled or another factory's or club's.
create function pg_temp.contact_can_open(contact uuid, account text default null, disabled boolean default false) returns text
language plpgsql security definer as $f$
declare
  d jsonb;
begin
  if account is not null then
    update public.profiles set email = ' Factory-Contact@access-test.invalid', disabled_at = case when disabled then now() end where id = pg_temp.user_id(account);
    if not found then raise exception 'no such account'; end if;
    update public.contacts set email = 'factory-contact@access-test.invalid' where id = contact;
  end if;
  d := private.email_details('0000ace5-0000-4000-8000-0000000d0001', null, null, contact);
  return (d ->> 'can_open') || ' ' || coalesce(jsonb_array_length(d -> 'items')::text, 'no items');
end $f$;
select pg_temp.check('emails without sign-in: a factory contact with no account gets no button, and the items', 'admin',
  $q$select (pg_temp.contact_can_open('0000ace5-0000-4000-8000-0000000f0011') = 'false 1')::int$q$, '1');
select pg_temp.check('emails without sign-in: one with the factory''s account gets the button', 'admin',
  $q$select (pg_temp.contact_can_open('0000ace5-0000-4000-8000-0000000f0011', 'factory') = 'true no items')::int$q$, '1');
select pg_temp.check('emails without sign-in: one whose account is disabled gets no button', 'admin',
  $q$select (pg_temp.contact_can_open('0000ace5-0000-4000-8000-0000000f0011', 'factory', true) = 'false 1')::int$q$, '1');
select pg_temp.check('emails without sign-in: one with a club account gets no button on another club''s order', 'admin',
  $q$select (pg_temp.contact_can_open('0000ace5-0000-4000-8000-0000000f0011', 'club_b') = 'false 1')::int$q$, '1');
select pg_temp.check('emails without sign-in: a club contact with no account gets no button', 'admin',
  $q$select (pg_temp.contact_can_open('0000ace5-0000-4000-8000-0000000b0002') = 'false 1')::int$q$, '1');
select pg_temp.check('emails without sign-in: one with the club''s account gets the button', 'admin',
  $q$select (pg_temp.contact_can_open('0000ace5-0000-4000-8000-0000000b0002', 'club') = 'true no items')::int$q$, '1');
create function pg_temp.note_can_open(contact uuid) returns text language plpgsql security definer as $f$
declare
  note uuid;
begin
  insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0001', 'From MARGEN') returning id into note;
  return private.order_note_email_details(note, null, contact) ->> 'can_open';
end $f$;
select pg_temp.check('emails without sign-in: a note''s email too', 'admin',
  $q$select (pg_temp.note_can_open('0000ace5-0000-4000-8000-0000000f0011') = 'false')::int$q$, '1');
select pg_temp.check('emails without sign-in: ' || w || ' can''t call it', w,
  $q$select private.contact_opens_order(gen_random_uuid(), gen_random_uuid())$q$, 'denied')
from unnest(array['factory', 'club', 'admin']) w;
select pg_temp.check('emails without sign-in: ' || w || ' can''t read an order''s items with it', w,
  $q$select private.order_email_items('0000ace5-0000-4000-8000-0000000d0001')$q$, 'denied')
from unnest(array['factory_b', 'club_b', 'dealer']) w;
select pg_temp.check('email_outbox: order request emails admins', 'admin', $q$select count(*) from public.email_outbox where kind = 'order_request' and order_request_id = '0000ace5-0000-4000-8000-0000000b0006' and recipient_id = '0000ace5-0000-4000-8000-000000000001'$q$, '1');
select pg_temp.check('email_outbox: order request emails only admins', 'admin', $q$select count(*) from public.email_outbox o join public.profiles p on p.id = o.recipient_id where o.order_request_id = '0000ace5-0000-4000-8000-0000000b0006' and p.role <> 'admin'$q$, '0');
select pg_temp.check('email_outbox: athlete notes email the other admins', 'admin', $q$select pg_temp.athlete_note_emails()$q$, '4');
select pg_temp.check('email_outbox: other notes email nobody', 'admin', $q$select count(*) from public.email_outbox where note_id = '0000ace5-0000-4000-8000-0000000b0005'$q$, '0');
select pg_temp.check('email_outbox: undoing shipped cancels the waiting email', 'admin', $q$select pg_temp.undo_shipping()$q$, '1');
select pg_temp.check('email_outbox: reassigning swaps the factory email', 'admin', $q$select pg_temp.reassign_order()$q$, '2');
select pg_temp.check('email_outbox: admin can''t send a skipped email', 'admin', $q$update public.email_outbox set status = 'pending' where status = 'skipped'$q$, 'error');
select pg_temp.check('email_outbox: factory sees nothing', 'factory', $q$select count(*) from public.email_outbox$q$, '0');
select pg_temp.check('email_outbox: club sees nothing', 'club', $q$select count(*) from public.email_outbox$q$, '0');
select pg_temp.check('email_outbox: sees nothing', 'club_b', $q$select count(*) from public.email_outbox$q$, '0');
select pg_temp.check('email_outbox: sees nothing', 'anon', $q$select count(*) from public.email_outbox$q$, '0');
select pg_temp.check('email_outbox: admin can''t add directly', 'admin', $q$insert into public.email_outbox (kind, recipient_email) values ('order_request', 'x@y.co')$q$, 'denied');
select pg_temp.check('email_outbox: can''t add', 'anon', $q$insert into public.email_outbox (kind, recipient_email) values ('order_request', 'x@y.co')$q$, 'denied');
select pg_temp.check('email_outbox: admin can''t change the recipient', 'admin', $q$update public.email_outbox set recipient_email = 'x@y.co'$q$, 'denied');
select pg_temp.check('email_outbox: admin can''t delete', 'admin', $q$delete from public.email_outbox$q$, 'denied');
select pg_temp.check('email_outbox: admin can cancel', 'admin', $q$with x as (update public.email_outbox set status = 'cancelled' where contact_id = '0000ace5-0000-4000-8000-0000000f0011' returning 1) select (count(*) > 0)::int from x$q$, '1');
select pg_temp.check('email_outbox: factory can''t cancel', 'factory', $q$with x as (update public.email_outbox set status = 'cancelled' returning 1) select count(*) from x$q$, '0');

-- Contacts: factory and club users see and manage the contacts of their own factory or organization.
select pg_temp.check('contacts: factory sees its factory''s contacts', 'factory', $q$select count(*) from public.contacts$q$, '2');
select pg_temp.check('contacts: other factory sees only its own', 'factory_b', $q$select count(*) from public.contacts where id <> '0000ace5-0000-4000-8000-0000000f0012'$q$, '0');
select pg_temp.check('contacts: club sees its organization''s contacts', 'club', $q$select count(*) from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0002'$q$, '1');
select pg_temp.check('contacts: club sees only its own', 'club', $q$select count(*) from public.contacts$q$, '1');
select pg_temp.check('contacts: unlinked club sees nothing', 'club_b', $q$select count(*) from public.contacts$q$, '0');
select pg_temp.check('contacts: factory changes its contact', 'factory', $q$with x as (update public.contacts set email = 'new@example.invalid' where id = '0000ace5-0000-4000-8000-0000000f0011' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('contacts: factory can''t change other contacts', 'factory', $q$with x as (update public.contacts set email = 'new@example.invalid' where id in ('0000ace5-0000-4000-8000-0000000b0002', '0000ace5-0000-4000-8000-0000000f0012') returning 1) select count(*) from x$q$, '0');
select pg_temp.check('contacts: club changes its contact', 'club', $q$with x as (update public.contacts set first_name = 'New' where id = '0000ace5-0000-4000-8000-0000000b0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('contacts: factory can''t delete contacts', 'factory', $q$with x as (delete from public.contacts returning 1) select count(*) from x$q$, '0');
select pg_temp.check('contacts: factory can''t add directly', 'factory', $q$insert into public.contacts (first_name, last_name) values ('A', 'B')$q$, 'denied');
select pg_temp.check('contacts: email must look like one', 'admin', $q$update public.contacts set email = 'not an email' where id = '0000ace5-0000-4000-8000-0000000b0002'$q$, 'error');
select pg_temp.check('contacts: club sets its contact''s phone and city', 'club', $q$with x as (update public.contacts set phone = '+33 6 12 34 56 78', whatsapp = true, city = 'Paris' where id = '0000ace5-0000-4000-8000-0000000b0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('contacts: club can''t set other contacts'' phones', 'club', $q$with x as (update public.contacts set phone = '1' where id = '0000ace5-0000-4000-8000-0000000f0011' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('contacts: factory sets its contact''s country', 'factory', $q$with x as (update public.contacts set country = 'France' where id = '0000ace5-0000-4000-8000-0000000f0011' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('contacts: phone is at most 50 characters', 'admin', $q$update public.contacts set phone = repeat('1', 51) where id = '0000ace5-0000-4000-8000-0000000b0002'$q$, 'error');
select pg_temp.check('add_my_contact: factory adds one to its factory', 'factory', $q$select pg_temp.add_contact()$q$, '1');
select pg_temp.check('add_my_contact: club adds one to its organization', 'club', $q$select pg_temp.add_contact()$q$, '10');
select pg_temp.check('add_my_contact: unlinked club is refused', 'club_b', $q$select public.add_my_contact('A', 'B')$q$, 'denied');
select pg_temp.check('add_my_contact: admin is refused (uses Contacts)', 'admin', $q$select public.add_my_contact('A', 'B')$q$, 'denied');
select pg_temp.check('add_my_contact: the public can''t call it', 'anon', $q$select public.add_my_contact('A', 'B')$q$, 'denied');
select pg_temp.check('add_my_contact: needs a name', 'factory', $q$select public.add_my_contact('', 'B')$q$, 'error');
select pg_temp.check('factory_contacts: admin sees them', 'admin', $q$select count(*) from public.factory_contacts where contact_id in ('0000ace5-0000-4000-8000-0000000f0011', '0000ace5-0000-4000-8000-0000000f0013', '0000ace5-0000-4000-8000-0000000f0012')$q$, '3');
select pg_temp.check('factory_contacts: factory sees its own', 'factory', $q$select count(*) from public.factory_contacts$q$, '2');
select pg_temp.check('factory_contacts: other factory sees only its own', 'factory_b', $q$select count(*) from public.factory_contacts where factory_id = '0000ace5-0000-4000-8000-0000000f0001'$q$, '0');
select pg_temp.check('factory_contacts: sees nothing', 'club', $q$select count(*) from public.factory_contacts$q$, '0');
select pg_temp.check('factory_contacts: sees nothing', 'club_b', $q$select count(*) from public.factory_contacts$q$, '0');
select pg_temp.check('factory_contacts: sees nothing', 'anon', $q$select count(*) from public.factory_contacts$q$, '0');
select pg_temp.check('factory_contacts: making a default replaces the old one', 'factory', $q$select pg_temp.switch_factory_default()$q$, '1');
select pg_temp.check('factory_contacts: other factory can''t change the default', 'factory_b', $q$with x as (update public.factory_contacts set is_default = true where contact_id = '0000ace5-0000-4000-8000-0000000f0013' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('factory_contacts: factory can''t move a link', 'factory', $q$update public.factory_contacts set contact_id = '0000ace5-0000-4000-8000-0000000b0002' where contact_id = '0000ace5-0000-4000-8000-0000000f0013'$q$, 'denied');
select pg_temp.check('factory_contacts: factory can''t link other contacts', 'factory', $q$insert into public.factory_contacts (factory_id, contact_id) values ('0000ace5-0000-4000-8000-0000000f0001', '0000ace5-0000-4000-8000-0000000b0002')$q$, 'denied');
select pg_temp.check('factory_contacts: factory unlinks its contact', 'factory', $q$with x as (delete from public.factory_contacts where contact_id = '0000ace5-0000-4000-8000-0000000f0013' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('factory_contacts: other factory can''t unlink', 'factory_b', $q$with x as (delete from public.factory_contacts where factory_id = '0000ace5-0000-4000-8000-0000000f0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('factory_contacts: club can''t unlink', 'club', $q$with x as (delete from public.factory_contacts returning 1) select count(*) from x$q$, '0');
select pg_temp.check('factory_contacts: admin links a contact', 'admin', $q$insert into public.factory_contacts (factory_id, contact_id) values ('0000ace5-0000-4000-8000-0000000f0001', '0000ace5-0000-4000-8000-0000000b0002')$q$, 'ok');
select pg_temp.check('organization_contacts: club sees its own', 'club', $q$select count(*) from public.organization_contacts$q$, '1');
select pg_temp.check('organization_contacts: club chooses the default', 'club', $q$with x as (update public.organization_contacts set is_default = true where contact_id = '0000ace5-0000-4000-8000-0000000b0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('organization_contacts: club can''t link other contacts', 'club', $q$insert into public.organization_contacts (organization_id, contact_id) values ('0000ace5-0000-4000-8000-0000000b0001', '0000ace5-0000-4000-8000-0000000f0011')$q$, 'denied');
select pg_temp.check('organization_contacts: club unlinks its contact', 'club', $q$with x as (delete from public.organization_contacts where contact_id = '0000ace5-0000-4000-8000-0000000b0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('organization_contacts: unlinked club can''t unlink', 'club_b', $q$with x as (delete from public.organization_contacts returning 1) select count(*) from x$q$, '0');
select pg_temp.check('email_settings: admin sees them', 'admin', $q$select count(*) from public.email_settings$q$, '1');
select pg_temp.check('email_settings: sees nothing', 'club', $q$select count(*) from public.email_settings$q$, '0');
select pg_temp.check('email_settings: admin can''t change them in the app', 'admin', $q$with x as (update public.email_settings set mode = 'live' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('set_email_sending_paused: admin pauses sending', 'admin', $q$select pg_temp.pause_sending()$q$, '1');
select pg_temp.check('set_email_sending_paused: club can''t', 'club', $q$select public.set_email_sending_paused(true)$q$, 'denied');
select pg_temp.check('set_email_sending_paused: the public can''t', 'anon', $q$select public.set_email_sending_paused(true)$q$, 'denied');
select pg_temp.check('set_email_kind_enabled: admin turns emails off and on', 'admin', $q$select pg_temp.turn_emails_off()$q$, '4');
select pg_temp.check('set_email_kind_enabled: refuses an unknown kind', 'admin', $q$select public.set_email_kind_enabled('nonsense', false)$q$, 'error');
select pg_temp.check('set_email_kind_enabled: factory can''t', 'factory', $q$select public.set_email_kind_enabled('order_request', false)$q$, 'denied');
select pg_temp.check('send_sample_email: goes to the admin who asks', 'admin', $q$select (public.send_sample_email('order_shipped') = 'admin@access-test.invalid')::int$q$, '1');
select pg_temp.check('send_sample_email: club can''t', 'club', $q$select public.send_sample_email('order_shipped')$q$, 'denied');
select pg_temp.check('set_admin_email: admin chooses who gets admin emails', 'admin', $q$select pg_temp.mute_admin_email()$q$, '5');
select pg_temp.check('set_admin_email: only for admins', 'admin', $q$select public.set_admin_email('0000ace5-0000-4000-8000-000000000004', 'quote_request', false)$q$, 'error');
select pg_temp.check('set_admin_email: refuses an email that isn''t for admins', 'admin', $q$select public.set_admin_email(auth.uid(), 'order_shipped', false)$q$, 'error');
select pg_temp.check('set_admin_email: factory can''t', 'factory', $q$select public.set_admin_email(auth.uid(), 'quote_request', false)$q$, 'denied');
select pg_temp.check('set_admin_email: the public can''t', 'anon', $q$select public.set_admin_email('0000ace5-0000-4000-8000-000000000004', 'quote_request', false)$q$, 'denied');
select pg_temp.check('set_email_sender: admin changes the sender and wait', 'admin', $q$select pg_temp.change_sender()$q$, '1');
select pg_temp.check('set_email_sender: refuses a sender that isn''t an address', 'admin', $q$select public.set_email_sender('MARGEN', 5)$q$, 'error');
select pg_temp.check('set_email_sender: refuses a wait over an hour', 'admin', $q$select public.set_email_sender('test@example.invalid', 61)$q$, 'error');
select pg_temp.check('set_email_sender: club can''t', 'club', $q$select public.set_email_sender('test@example.invalid', 5)$q$, 'denied');
select pg_temp.check('notes: admin sees every order''s notes', 'admin', $q$select pg_temp.order_notes_seen()$q$, '2');
select pg_temp.check('notes: factory sees its order''s notes only', 'factory', $q$select pg_temp.order_notes_seen()$q$, '1');
select pg_temp.check('notes: other factory sees its own order''s notes only', 'factory_b', $q$select pg_temp.order_notes_seen()$q$, '1');
select pg_temp.check('notes: club sees no order notes', 'club', $q$select pg_temp.order_notes_seen()$q$, '0');
select pg_temp.check('notes: factory adds a note to its order', 'factory', $q$insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0001', 'Hi')$q$, 'ok');
select pg_temp.check('notes: factory can''t add a note to another factory''s order', 'factory', $q$insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0002', 'Hi')$q$, 'denied');
select pg_temp.check('notes: factory can''t add other notes', 'factory', $q$insert into public.notes (factory_id, body) values ('0000ace5-0000-4000-8000-0000000f0001', 'Hi')$q$, 'denied');
select pg_temp.check('notes: club can''t add a note to its order', 'club', $q$insert into public.notes (order_id, body) values ('0000ace5-0000-4000-8000-0000000d0001', 'Hi')$q$, 'denied');
select pg_temp.check('notes: written in the signed-in user''s name', 'factory', $q$with x as (insert into public.notes (order_id, body, created_by) values ('0000ace5-0000-4000-8000-0000000d0001', 'Hi', '0000ace5-0000-4000-8000-000000000001') returning created_by) select count(*) from x where created_by = auth.uid()$q$, '1');
select pg_temp.check('notes: factory deletes only its own order notes', 'factory', $q$select pg_temp.factory_deletes_notes()$q$, '1');
select pg_temp.check('email_outbox: a factory''s order note emails the admins', 'factory', $q$select pg_temp.factory_note_emails()$q$, '1');
select pg_temp.check('email_outbox: an admin''s order note emails the factory', 'admin', $q$select pg_temp.admin_note_emails()$q$, '3');
select pg_temp.check('claim_due_emails: the public can''t call it', 'anon', $q$select public.claim_due_emails('x', 1)$q$, 'denied');
select pg_temp.check('claim_due_emails: admin can''t call it', 'admin', $q$select public.claim_due_emails('x', 1)$q$, 'denied');
-- The task emails to the admin who created a task are queued by the database only.
select pg_temp.check('queue_task_creator_email: ' || w || ' can''t call it', w,
  $q$select private.queue_task_creator_email('task_done', gen_random_uuid(), null)$q$, 'denied')
from unnest(array['admin', 'factory', 'marketing', 'designer']) w;
select pg_temp.check('task_email_details: ' || w || ' can''t call it', w,
  $q$select private.task_email_details(gen_random_uuid(), gen_random_uuid(), null)$q$, 'denied')
from unnest(array['admin', 'factory', 'marketing']) w;
select pg_temp.check('finish_email: signed-in users can''t call it', 'factory', $q$select public.finish_email('x', '0000ace5-0000-4000-8000-000000000000', null, null)$q$, 'denied');

-- Status colours: everyone signed in reads them, only admins change them.
insert into public.status_colors (kind, status, background) values ('order', 'shipped', '#00aa00')
  on conflict (kind, status) do update set background = excluded.background;
select pg_temp.check('status_colors: factory reads them', 'factory', $q$select (count(*) > 0)::int from public.status_colors$q$, '1');
select pg_temp.check('status_colors: club reads them', 'club', $q$select (count(*) > 0)::int from public.status_colors$q$, '1');
select pg_temp.check('status_colors: the public can''t read them', 'anon', $q$select count(*) from public.status_colors$q$, 'denied');
select pg_temp.check('status_colors: admin can set one', 'admin', $q$insert into public.status_colors (kind, status, background) values ('order', 'new', '#123456') on conflict (kind, status) do update set background = excluded.background$q$, 'ok');
select pg_temp.check('status_colors: admin can reset one', 'admin', $q$with x as (delete from public.status_colors where kind = 'order' and status = 'shipped' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('status_colors: only hex colours', 'admin', $q$update public.status_colors set background = 'red'$q$, 'error');
select pg_temp.check('status_colors: only known statuses', 'admin', $q$insert into public.status_colors (kind, status, background) values ('order', 'closed', '#123456')$q$, 'error');
select pg_temp.check('status_colors: factory can''t set one', 'factory', $q$insert into public.status_colors (kind, status, background) values ('order', 'cancelled', '#123456')$q$, 'denied');
select pg_temp.check('status_colors: club can''t change them', 'club', $q$with x as (update public.status_colors set background = '#000000' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('status_colors: factory can''t reset them', 'factory', $q$with x as (delete from public.status_colors returning 1) select count(*) from x$q$, '0');

-- The admin Dashboard's Orders by status: my_order_counts counts every order for an admin. dashboard_counts is gone.
select pg_temp.check('order counts: an admin counts every order', 'admin', $q$select ((public.my_order_counts()->>'orders')::int = (select count(*) from public.orders))::int$q$, '1');
select pg_temp.check('order counts: each status counts the orders in it, archived ones aside', 'admin', $q$select ((select coalesce(sum(v::int), 0) from jsonb_each_text(public.my_order_counts()->'order_statuses') t(k, v)) = (select count(*) from public.orders where archived_at is null))::int$q$, '1');
select pg_temp.check('dashboard_counts: removed', 'admin', $q$select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'dashboard_counts'$q$, '0');

-- Disabled accounts (profiles.disabled_at, set only by the manage-user function with the secret key).
-- Nobody signed in can disable or enable an account, and a disabled account can't be made an admin.
select pg_temp.check('profiles: admin can''t disable an account directly', 'admin', $q$update public.profiles set disabled_at = now() where id = '0000ace5-0000-4000-8000-000000000002'$q$, 'denied');
select pg_temp.check('profiles: factory can''t enable itself', 'factory', $q$update public.profiles set disabled_at = null where id = '0000ace5-0000-4000-8000-000000000002'$q$, 'denied');

-- The factory and club accounts are now disabled (as the test's owner), with their sessions still open.
update public.profiles set disabled_at = now() where id in (pg_temp.user_id('factory'), pg_temp.user_id('club'));
select pg_temp.check('disabled: factory sees no orders', 'factory', $q$select count(*) from public.orders$q$, '0');
select pg_temp.check('disabled: factory can''t change its order', 'factory', $q$with x as (update public.orders set tracking_number = 'X' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('disabled: factory sees no factory', 'factory', $q$select count(*) from public.factories$q$, '0');
select pg_temp.check('disabled: club sees no orders', 'club', $q$select count(*) from public.orders$q$, '0');
select pg_temp.check('disabled: club sees no organization', 'club', $q$select count(*) from public.organizations$q$, '0');
select pg_temp.check('disabled: club can''t send an order', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}]', '')$q$, 'denied');
select pg_temp.check('disabled: still reads its own profile', 'club', $q$select count(*) from public.profiles where disabled_at is not null and id = '0000ace5-0000-4000-8000-000000000004'$q$, '1');
select pg_temp.check('disabled: admin still sees it', 'admin', $q$select count(*) from public.profiles where disabled_at is not null and id in ('0000ace5-0000-4000-8000-000000000002', '0000ace5-0000-4000-8000-000000000004')$q$, '2');
select pg_temp.check('disabled: can''t be made an admin', 'admin', $q$update public.profiles set role = 'admin' where id = '0000ace5-0000-4000-8000-000000000004'$q$, 'error');
update public.profiles set disabled_at = null where id in (pg_temp.user_id('factory'), pg_temp.user_id('club'));
select pg_temp.check('enabled again: factory sees its order', 'factory', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '1');

-- must_change_password: set only by the create-user function; password_changed() clears the caller's own flag.
update public.profiles set must_change_password = true where id in (pg_temp.user_id('club'), pg_temp.user_id('club_b'));
select pg_temp.check('profiles: can''t clear the temporary-password flag directly', 'club', $q$update public.profiles set must_change_password = false where id = '0000ace5-0000-4000-8000-000000000004'$q$, 'denied');
select pg_temp.check('profiles: admin can''t set the temporary-password flag', 'admin', $q$update public.profiles set must_change_password = true where id = '0000ace5-0000-4000-8000-000000000002'$q$, 'denied');
-- The club calls password_changed(); then (as the admin) their flag is off and club_b's still on.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('club'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.password_changed();
reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.check('password_changed: clears only your own flag', 'admin', $q$select count(*) from public.profiles where id in ('0000ace5-0000-4000-8000-000000000004', '0000ace5-0000-4000-8000-000000000006') and must_change_password$q$, '1');
select pg_temp.check('password_changed: the public can''t call it', 'anon', $q$select public.password_changed()$q$, 'denied');
update public.profiles set must_change_password = false where id in (pg_temp.user_id('club'), pg_temp.user_id('club_b'));

-- Email addresses must be full ones (name@domain.ending), as in the app's forms.
select pg_temp.check('leads: email must be a full address', 'admin', $q$insert into public.leads (first_name, last_name, email) values ('Bad', 'Email', 'name@example')$q$, 'error');
select pg_temp.check('leads: a full email is fine', 'admin', $q$with x as (insert into public.leads (first_name, last_name, email) values ('Good', 'Email', 'name@example.com') returning 1) select count(*) from x$q$, '1');
select pg_temp.check('contacts: email must be a full address', 'admin', $q$insert into public.contacts (first_name, last_name, email) values ('Bad', 'Email', 'name example.com')$q$, 'error');

-- Deleting an organization: refused while it has orders neither cancelled nor archived, or club accounts linked
-- to it. Its cancelled and archived orders stay, with its name (orders.organization_name).
create function pg_temp.delete_organization_with(order_status text, archived boolean, linked_user text) returns int language plpgsql as $f$
declare
  org uuid := '0000ace5-0000-4000-8000-0000000b0020';
  made uuid;
begin
  insert into public.organizations (id, name) values (org, 'Access test organization to delete');
  if order_status is not null then
    insert into public.orders (margen_order_id, organization_id, delivery_name, delivery_phone, delivery_address_line1, delivery_city, delivery_country) values ('ACCESS_TEST_DEL', org, 'Kai Test', '+1 808 555 0100', '1 Test Street', 'Honolulu', 'United States') returning id into made;
    update public.orders set order_status = 'cancelled', archived_at = null where id = made and delete_organization_with.order_status = 'cancelled';
    if delete_organization_with.order_status = 'shipped' then
      -- Complete enough to be sent: a contact with an email, and items.
      insert into public.organization_contacts (organization_id, contact_id, is_default) values (org, '0000ace5-0000-4000-8000-0000000b0002', true);
      insert into public.order_items (order_id, item_id, size, quantity) values (made, '0000ace5-0000-4000-8000-0000000e0001', 'M', 1);
      update public.orders set factory_id = '0000ace5-0000-4000-8000-0000000f0001' where id = made;
      perform pg_temp.walk_order(made, 'shipped');
      if archived then
        update public.orders set archived_at = now() where id = made;
      end if;
    end if;
  end if;
  if linked_user is not null then
    update public.profiles set organization_id = org where id = pg_temp.user_id(linked_user);
  end if;
  delete from public.organizations where id = org;
  return (select count(*) from public.orders where id = made and organization_id is null and organization_name = 'Access test organization to delete');
end $f$;
select pg_temp.check('organizations: can''t delete one with an order still going', 'admin', $q$select pg_temp.delete_organization_with('new', false, null)$q$, 'error');
select pg_temp.check('organizations: can''t delete one with a shipped order not archived', 'admin', $q$select pg_temp.delete_organization_with('shipped', false, null)$q$, 'error');
select pg_temp.check('organizations: can''t delete one with a club account linked', 'admin', $q$select pg_temp.delete_organization_with(null, false, 'club_b')$q$, 'error');
select pg_temp.check('organizations: deleting keeps a cancelled order, with the name', 'admin', $q$select pg_temp.delete_organization_with('cancelled', false, null)$q$, '1');
select pg_temp.check('organizations: deleting keeps an archived order, with the name', 'admin', $q$select pg_temp.delete_organization_with('shipped', true, null)$q$, '1');
select pg_temp.check('organizations: deleting one with nothing linked', 'admin', $q$select pg_temp.delete_organization_with(null, false, null)$q$, '0');
select pg_temp.check('organizations: club can''t delete', 'club', $q$with x as (delete from public.organizations where id = '0000ace5-0000-4000-8000-0000000b0001' returning 1) select count(*) from x$q$, '0');

-- Tasks. Task 1 is for the factory user (with a note from the admin), task 2 for the admin. Added here, after the
-- admin-only checks above, as the factory user can read their task's notes.
insert into public.tasks (id, title, assignee_id) values
  ('0000ace5-0000-4000-8000-0000000a0001', 'Access test task for the factory', pg_temp.user_id('factory')),
  ('0000ace5-0000-4000-8000-0000000a0002', 'Access test task for the admin', pg_temp.user_id('admin'));
insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a0001', 'Access test task note');
select pg_temp.check('tasks: admin sees every task', 'admin', $q$select count(*) from public.tasks where id::text like '0000ace5-%'$q$, '2');
select pg_temp.check('tasks: factory sees only its own', 'factory', $q$select count(*) from public.tasks$q$, '1');
select pg_temp.check('tasks: other factory sees none', 'factory_b', $q$select count(*) from public.tasks$q$, '0');
select pg_temp.check('tasks: club sees none', 'club', $q$select count(*) from public.tasks$q$, '0');
select pg_temp.check('tasks: factory changes the status', 'factory', $q$with x as (update public.tasks set status = 'in_progress' where id = '0000ace5-0000-4000-8000-0000000a0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('tasks: done sets when it was completed', 'factory', $q$with x as (update public.tasks set status = 'done' where id = '0000ace5-0000-4000-8000-0000000a0001' returning completed_at) select count(*) from x where completed_at is not null$q$, '1');
select pg_temp.check('tasks: factory can''t change the title', 'factory', $q$update public.tasks set title = 'x' where id = '0000ace5-0000-4000-8000-0000000a0001'$q$, 'denied');
select pg_temp.check('tasks: factory can''t give it to someone else', 'factory', $q$update public.tasks set assignee_id = '0000ace5-0000-4000-8000-000000000001' where id = '0000ace5-0000-4000-8000-0000000a0001'$q$, 'denied');
select pg_temp.check('tasks: factory can''t add', 'factory', $q$insert into public.tasks (title, assignee_id) values ('x', '0000ace5-0000-4000-8000-000000000002')$q$, 'denied');
select pg_temp.check('tasks: factory can''t delete', 'factory', $q$with x as (delete from public.tasks returning 1) select count(*) from x$q$, '0');
select pg_temp.check('tasks: other factory can''t change it', 'factory_b', $q$with x as (update public.tasks set status = 'done' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('tasks: club can''t add', 'club', $q$insert into public.tasks (title) values ('x')$q$, 'denied');
select pg_temp.check('tasks: admin can''t give one to a club', 'admin', $q$insert into public.tasks (title, assignee_id) values ('x', '0000ace5-0000-4000-8000-000000000004')$q$, 'error');
select pg_temp.check('tasks: admin gives one to the other factory', 'admin', $q$insert into public.tasks (title, assignee_id) values ('x', '0000ace5-0000-4000-8000-000000000003')$q$, 'ok');
select pg_temp.check('tasks: emails the person it''s for', 'admin', $q$select count(*) from public.email_outbox where task_id = '0000ace5-0000-4000-8000-0000000a0001' and kind = 'task_assigned' and recipient_id = '0000ace5-0000-4000-8000-000000000002'$q$, '1');
-- Athletes: a task can be given to them; they see it, change its status and add notes, but not change the rest.
insert into public.tasks (id, title, assignee_id) values ('0000ace5-0000-4000-8000-0000000a00a9', 'Access test task for the athlete', pg_temp.user_id('athlete'));
select pg_temp.check('tasks: an athlete sees the task given to them, and only it', 'athlete', $q$select count(*) from public.tasks where id = '0000ace5-0000-4000-8000-0000000a00a9'$q$, '1');
select pg_temp.check('tasks: an athlete sees no one else''s', 'athlete', $q$select count(*) from public.tasks where id <> '0000ace5-0000-4000-8000-0000000a00a9'$q$, '0');
select pg_temp.check('tasks: an athlete changes its status', 'athlete', $q$with x as (update public.tasks set status = 'done' where id = '0000ace5-0000-4000-8000-0000000a00a9' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('tasks: an athlete can''t change its title', 'athlete', $q$update public.tasks set title = 'x' where id = '0000ace5-0000-4000-8000-0000000a00a9'$q$, 'denied');
select pg_temp.check('tasks: an athlete adds a note to it', 'athlete', $q$insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a00a9', 'x')$q$, 'ok');
select pg_temp.check('tasks: an athlete can''t add a task', 'athlete', $q$insert into public.tasks (title) values ('x')$q$, 'denied');
select pg_temp.check('tasks: a club user can''t be given one', 'admin', $q$insert into public.tasks (title, assignee_id) values ('x', '0000ace5-0000-4000-8000-000000000004')$q$, 'error');
delete from public.tasks where id = '0000ace5-0000-4000-8000-0000000a00a9';
select pg_temp.check('notes: factory sees its task''s notes', 'factory', $q$select count(*) from public.notes where task_id = '0000ace5-0000-4000-8000-0000000a0001'$q$, '1');
select pg_temp.check('notes: factory adds a note to its task', 'factory', $q$insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a0001', 'x')$q$, 'ok');
select pg_temp.check('notes: factory can''t add to someone else''s task', 'factory', $q$insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a0002', 'x')$q$, 'denied');
select pg_temp.check('notes: other factory doesn''t see the task''s notes', 'factory_b', $q$select count(*) from public.notes where task_id is not null$q$, '0');
select pg_temp.check('notes: other factory can''t add to the task', 'factory_b', $q$insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a0001', 'x')$q$, 'denied');


-- Availability. The admin is free on a day in 2030; the second block stands for someone else's free time.
insert into public.availability_blocks (user_id, starts_at, ends_at) values
  (pg_temp.user_id('admin'), '2030-01-07 09:00Z', '2030-01-07 11:00Z'),
  (pg_temp.user_id('factory'), '2030-01-07 10:00Z', '2030-01-07 12:00Z');
select pg_temp.check('availability: admin sees everyone''s free times', 'admin', $q$select count(*) from public.availability_blocks where starts_at >= '2030-01-07' and starts_at < '2030-01-08'$q$, '2');
select pg_temp.check('availability: factory sees none', 'factory', $q$select count(*) from public.availability_blocks$q$, '0');
select pg_temp.check('availability: club sees none', 'club', $q$select count(*) from public.availability_blocks$q$, '0');
select pg_temp.check('availability: visitors see none', 'anon', $q$select count(*) from public.availability_blocks$q$, '0');
select pg_temp.check('availability: Marketing sees everyone''s free times', 'marketing', $q$select count(*) from public.availability_blocks where starts_at >= '2030-01-07' and starts_at < '2030-01-08'$q$, '2');
select pg_temp.check('availability: Designer sees everyone''s free times', 'designer', $q$select count(*) from public.availability_blocks where starts_at >= '2030-01-07' and starts_at < '2030-01-08'$q$, '2');
select pg_temp.check('availability: Dealer sees everyone''s free times', 'dealer', $q$select count(*) from public.availability_blocks where starts_at >= '2030-01-07' and starts_at < '2030-01-08'$q$, '2');
select pg_temp.check('availability: Athlete sees none', 'athlete', $q$select count(*) from public.availability_blocks$q$, '0');
select pg_temp.check('availability: Marketing saves their own week', 'marketing', $q$do $d$ begin
  perform public.set_my_availability('2030-01-14', '2030-01-21', '[{"starts_at": "2030-01-15T09:00:00Z", "ends_at": "2030-01-15T10:00:00Z"}]'::jsonb);
  if (select count(*) from public.availability_blocks where user_id = auth.uid() and starts_at >= '2030-01-14') <> 1 then raise exception 'not saved'; end if;
end $d$$q$, 'ok');
select pg_temp.check('availability: Designer saves their week', 'designer', $q$select public.set_my_availability('2030-01-14', '2030-01-21', '[]'::jsonb)$q$, 'ok');
select pg_temp.check('availability: Dealer saves their week', 'dealer', $q$select public.set_my_availability('2030-01-14', '2030-01-21', '[]'::jsonb)$q$, 'ok');
select pg_temp.check('availability: Athlete can''t save', 'athlete', $q$select public.set_my_availability('2030-01-14', '2030-01-21', '[]'::jsonb)$q$, 'denied');
select pg_temp.check('meetings: a Dealer lists who they can meet: admins, Marketing, Designers and Dealers', 'dealer', $q$select count(*) from public.meeting_people() where id::text like '0000ace5-%' and role not in ('admin', 'marketing', 'designer', 'dealer')$q$, '0');
select pg_temp.check('meetings: a Designer can propose one to a Dealer', 'designer', $q$select (public.propose_meeting('Access test', null, 'call', null, null, now() + interval '2 days', now() + interval '2 days 1 hour', array['0000ace5-0000-4000-8000-000000000008'::uuid]) is not null)::int$q$, '1');
select pg_temp.check('meetings: not with a factory user', 'dealer', $q$select public.propose_meeting('Access test', null, 'call', null, null, now() + interval '2 days', now() + interval '2 days 1 hour', array['0000ace5-0000-4000-8000-000000000002'::uuid])$q$, 'error');
select pg_temp.check('meetings: a club can''t list who to meet', 'club', $q$select count(*) from public.meeting_people()$q$, '0');
select pg_temp.check('meetings: an athlete can''t propose one', 'athlete', $q$select public.propose_meeting('Access test', null, 'call', null, null, now() + interval '2 days', now() + interval '2 days 1 hour', array['0000ace5-0000-4000-8000-000000000001'::uuid])$q$, 'denied');
select pg_temp.check('availability: Marketing can''t add for someone else', 'marketing', $q$insert into public.availability_blocks (user_id, starts_at, ends_at) values ('0000ace5-0000-4000-8000-000000000001', '2030-01-16 09:00Z', '2030-01-16 10:00Z')$q$, 'denied');
-- Saving replaces the week's free times: these fail unless the count afterwards is right.
select pg_temp.check('availability: admin saves their week', 'admin', $q$do $d$ begin
  perform public.set_my_availability('2030-01-07Z', '2030-01-14Z', '[{"starts_at":"2030-01-08 09:00Z","ends_at":"2030-01-08 10:00Z"},{"starts_at":"2030-01-09 09:00Z","ends_at":"2030-01-09 09:30Z"}]');
  if (select count(*) from public.availability_blocks where user_id = auth.uid() and starts_at >= '2030-01-07' and starts_at < '2030-01-14') <> 2 then raise exception 'not saved'; end if;
end $d$$q$, 'ok');
select pg_temp.check('availability: saving a week leaves others'' times alone', 'admin', $q$do $d$ begin
  perform public.set_my_availability('2030-01-07Z', '2030-01-14Z', '[]');
  if (select count(*) from public.availability_blocks where starts_at >= '2030-01-07' and starts_at < '2030-01-14') <> 1 then raise exception 'wrong times removed'; end if;
end $d$$q$, 'ok');
select pg_temp.check('availability: a week is saved one at a time', 'admin', $q$select public.set_my_availability('2030-01-07Z', '2030-02-07Z', '[]')$q$, 'error');
select pg_temp.check('availability: free times stay in the week saved', 'admin', $q$select public.set_my_availability('2030-01-07Z', '2030-01-14Z', '[{"starts_at":"2030-01-20 09:00Z","ends_at":"2030-01-20 10:00Z"}]')$q$, 'error');
select pg_temp.check('availability: a free time ends after it starts', 'admin', $q$insert into public.availability_blocks (starts_at, ends_at) values ('2030-01-08 10:00Z', '2030-01-08 09:00Z')$q$, 'error');
select pg_temp.check('availability: admin can''t add for someone else', 'admin', $q$insert into public.availability_blocks (user_id, starts_at, ends_at) values ('0000ace5-0000-4000-8000-000000000002', '2030-01-08 09:00Z', '2030-01-08 10:00Z')$q$, 'denied');
select pg_temp.check('availability: admin can''t change someone else''s', 'admin', $q$with x as (update public.availability_blocks set ends_at = ends_at + interval '1 hour' where user_id <> auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('availability: admin can''t remove someone else''s', 'admin', $q$with x as (delete from public.availability_blocks where user_id <> auth.uid() returning 1) select count(*) from x$q$, '0');
select pg_temp.check('availability: factory can''t save free times', 'factory', $q$select public.set_my_availability('2030-01-07Z', '2030-01-14Z', '[]')$q$, 'denied');
select pg_temp.check('availability: factory can''t add', 'factory', $q$insert into public.availability_blocks (starts_at, ends_at) values ('2030-01-08 09:00Z', '2030-01-08 10:00Z')$q$, 'denied');
select pg_temp.check('availability: club can''t save free times', 'club', $q$select public.set_my_availability('2030-01-07Z', '2030-01-14Z', '[]')$q$, 'denied');

-- Meetings, between admins and Marketing users: meeting 1 is proposed by the admin to a second admin (added here)
-- and the Marketing user; meeting 2 by the Marketing user to the admin. Both are in 2030. Nobody writes the tables
-- directly: propose_meeting, answer_meeting and cancel_meeting do, checking who's asking.
insert into auth.users (id, email, aud, role)
values (pg_temp.user_id('admin_b'), 'admin_b@access-test.invalid', 'authenticated', 'authenticated');
-- admin_b is an Admin Automation account, so every check it runs also shows that one has exactly an Admin's access.
update public.profiles set role = 'admin', automation = true where id = pg_temp.user_id('admin_b');
insert into public.meeting_proposals (id, proposed_by, title, kind, starts_at, ends_at) values
  ('0000ace5-0000-4000-8000-0000000a1001', pg_temp.user_id('admin'), 'Access test meeting', 'call', '2030-01-08 09:00Z', '2030-01-08 09:30Z'),
  ('0000ace5-0000-4000-8000-0000000a1002', pg_temp.user_id('marketing'), 'Access test meeting 2', 'in_person', '2030-01-09 09:00Z', '2030-01-09 09:30Z');
insert into public.meeting_people (meeting_id, user_id) values
  ('0000ace5-0000-4000-8000-0000000a1001', pg_temp.user_id('admin_b')), ('0000ace5-0000-4000-8000-0000000a1001', pg_temp.user_id('marketing')), ('0000ace5-0000-4000-8000-0000000a1002', pg_temp.user_id('admin'));
select pg_temp.check('meetings: the admin sees the one they proposed and the one they''re invited to', 'admin', $q$select count(*) from public.meeting_proposals where id::text like '0000ace5-%'$q$, '2');
select pg_temp.check('meetings: an invited admin sees only theirs', 'admin_b', $q$select count(*) from public.meeting_proposals$q$, '1');
select pg_temp.check('meetings: Marketing sees theirs', 'marketing', $q$select count(*) from public.meeting_proposals where id::text like '0000ace5-%'$q$, '2');
select pg_temp.check('meetings: an invited admin sees everyone in it', 'admin_b', $q$select count(*) from public.meeting_people where meeting_id = '0000ace5-0000-4000-8000-0000000a1001'$q$, '2');
select pg_temp.check('meetings: an invited admin sees nobody in others''', 'admin_b', $q$select count(*) from public.meeting_people where meeting_id = '0000ace5-0000-4000-8000-0000000a1002'$q$, '0');
select pg_temp.check('meetings: Designer sees none', 'designer', $q$select count(*) from public.meeting_proposals$q$, '0');
select pg_temp.check('meetings: factory sees none', 'factory', $q$select count(*) from public.meeting_proposals$q$, '0');
select pg_temp.check('meetings: factory sees nobody in them', 'factory', $q$select count(*) from public.meeting_people$q$, '0');
select pg_temp.check('meetings: club sees none', 'club', $q$select count(*) from public.meeting_proposals$q$, '0');
select pg_temp.check('meetings: visitors see none', 'anon', $q$select count(*) from public.meeting_proposals$q$, '0');
select pg_temp.check('meetings: nobody adds one directly', 'admin', $q$insert into public.meeting_proposals (title, starts_at, ends_at) values ('x', '2030-01-10 09:00Z', '2030-01-10 09:30Z')$q$, 'denied');
select pg_temp.check('meetings: nobody adds people directly', 'admin', $q$insert into public.meeting_people (meeting_id, user_id) values ('0000ace5-0000-4000-8000-0000000a1001', pg_temp.user_id('admin'))$q$, 'denied');
select pg_temp.check('meetings: nobody changes one directly', 'admin', $q$with x as (update public.meeting_proposals set starts_at = starts_at + interval '1 hour' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('meetings: nobody answers directly', 'admin_b', $q$with x as (update public.meeting_people set answer = 'accepted' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('meetings: nobody deletes them', 'admin', $q$with x as (delete from public.meeting_proposals returning 1) select count(*) from x$q$, '0');
select pg_temp.check('meetings: an admin proposes one to several, and everyone gets the invite', 'admin', $q$do $d$ declare m uuid; begin
  m := public.propose_meeting('Group', 'Note', 'in_person', 'Office', '', '2030-01-10 09:00Z', '2030-01-10 10:00Z', array[pg_temp.user_id('admin_b'), pg_temp.user_id('marketing')]);
  if (select proposed_by from public.meeting_proposals where id = m) <> auth.uid() then raise exception 'not theirs'; end if;
  if (select count(*) from public.meeting_people where meeting_id = m) <> 2 then raise exception 'people missing'; end if;
  if (select count(*) from public.email_outbox where meeting_id = m and kind = 'meeting_proposed') <> 3 then raise exception 'not all emailed'; end if;
end $d$$q$, 'ok');
select pg_temp.check('meetings: Marketing proposes one to an admin', 'marketing', $q$select count(*) from (select public.propose_meeting('x', '', 'call', '', 'https://example.com', '2030-01-10 09:00Z', '2030-01-10 09:30Z', array[pg_temp.user_id('admin')])) x$q$, '1');
select pg_temp.check('meetings: an admin can meet a Designer', 'admin', $q$select public.propose_meeting('x', '', 'call', '', '', '2030-01-10 09:00Z', '2030-01-10 09:30Z', array[pg_temp.user_id('designer')])$q$, 'ok');
select pg_temp.check('meetings: not to an athlete', 'admin', $q$select public.propose_meeting('x', '', 'call', '', '', '2030-01-10 09:00Z', '2030-01-10 09:30Z', array[pg_temp.user_id('athlete')])$q$, 'error');
select pg_temp.check('meetings: not with yourself', 'admin', $q$select public.propose_meeting('x', '', 'call', '', '', '2030-01-10 09:00Z', '2030-01-10 09:30Z', array[pg_temp.user_id('admin')])$q$, 'error');
select pg_temp.check('meetings: with someone', 'admin', $q$select public.propose_meeting('x', '', 'call', '', '', '2030-01-10 09:00Z', '2030-01-10 09:30Z', '{}')$q$, 'error');
select pg_temp.check('meetings: a call or in person', 'admin', $q$select public.propose_meeting('x', '', 'video', '', '', '2030-01-10 09:00Z', '2030-01-10 09:30Z', array[pg_temp.user_id('admin_b')])$q$, 'error');
select pg_temp.check('meetings: not in the past', 'admin', $q$select public.propose_meeting('x', '', 'call', '', '', '2020-01-10 09:00Z', '2020-01-10 09:30Z', array[pg_temp.user_id('admin_b')])$q$, 'error');
select pg_temp.check('meetings: factory can''t propose', 'factory', $q$select public.propose_meeting('x', '', 'call', '', '', '2030-01-10 09:00Z', '2030-01-10 09:30Z', array[pg_temp.user_id('admin')])$q$, 'denied');
select pg_temp.check('meetings: a Designer can propose', 'designer', $q$select public.propose_meeting('x', '', 'call', '', '', '2030-01-10 09:00Z', '2030-01-10 09:30Z', array[pg_temp.user_id('admin')])$q$, 'ok');
select pg_temp.check('meetings: an invited admin accepts, and the proposer is emailed', 'admin_b', $q$do $d$ begin
  perform public.answer_meeting('0000ace5-0000-4000-8000-0000000a1001', 'accepted');
  if (select answer from public.meeting_people where meeting_id = '0000ace5-0000-4000-8000-0000000a1001' and user_id = auth.uid()) <> 'accepted' then raise exception 'not saved'; end if;
  if (select count(*) from public.email_outbox where meeting_id = '0000ace5-0000-4000-8000-0000000a1001' and kind = 'meeting_accepted' and recipient_id = pg_temp.user_id('admin')) <> 1 then raise exception 'not emailed'; end if;
end $d$$q$, 'ok');
select pg_temp.check('meetings: Marketing answers', 'marketing', $q$do $d$ begin
  perform public.answer_meeting('0000ace5-0000-4000-8000-0000000a1001', 'declined');
  if (select answer from public.meeting_people where meeting_id = '0000ace5-0000-4000-8000-0000000a1001' and user_id = auth.uid()) <> 'declined' then raise exception 'not saved'; end if;
end $d$$q$, 'ok');
select pg_temp.check('meetings: an invited admin declines, and the proposer is emailed', 'admin_b', $q$do $d$ begin
  perform public.answer_meeting('0000ace5-0000-4000-8000-0000000a1001', 'declined');
  if (select count(*) from public.email_outbox where meeting_id = '0000ace5-0000-4000-8000-0000000a1001' and kind = 'meeting_declined' and recipient_id = pg_temp.user_id('admin')) <> 1 then raise exception 'not emailed'; end if;
end $d$$q$, 'ok');
select pg_temp.check('meetings: only those invited answer', 'admin_b', $q$select public.answer_meeting('0000ace5-0000-4000-8000-0000000a1002', 'accepted')$q$, 'denied');
select pg_temp.check('meetings: the proposer isn''t asked to answer', 'admin', $q$select public.answer_meeting('0000ace5-0000-4000-8000-0000000a1001', 'accepted')$q$, 'denied');
select pg_temp.check('meetings: someone invited can''t cancel it', 'admin_b', $q$select public.cancel_meeting('0000ace5-0000-4000-8000-0000000a1001')$q$, 'denied');
select pg_temp.check('meetings: the proposer cancels it, and everyone invited is emailed', 'admin', $q$do $d$ begin
  perform public.cancel_meeting('0000ace5-0000-4000-8000-0000000a1001');
  if (select count(*) from public.email_outbox where meeting_id = '0000ace5-0000-4000-8000-0000000a1001' and kind = 'meeting_cancelled') <> 2 then raise exception 'wrong emails'; end if;
  if (select sequence from public.meeting_proposals where id = '0000ace5-0000-4000-8000-0000000a1001') <> 1 then raise exception 'calendars not told'; end if;
end $d$$q$, 'ok');
select pg_temp.check('availability: free times keep their kind', 'admin', $q$do $d$ begin
  perform public.set_my_availability('2030-02-04Z', '2030-02-11Z', '[{"starts_at": "2030-02-05T09:00:00Z", "ends_at": "2030-02-05T10:00:00Z", "kind": "in_person"}]'::jsonb);
  if (select kind from public.availability_blocks where user_id = auth.uid() and starts_at = '2030-02-05T09:00:00Z') <> 'in_person' then raise exception 'kind lost'; end if;
end $d$$q$, 'ok');
select pg_temp.check('availability: only a known kind', 'admin', $q$select public.set_my_availability('2030-02-04Z', '2030-02-11Z', '[{"starts_at": "2030-02-05T09:00:00Z", "ends_at": "2030-02-05T10:00:00Z", "kind": "video"}]'::jsonb)$q$, 'error');
select pg_temp.check('time zone: anyone signed in saves theirs', 'club', $q$select public.set_my_time_zone('Europe/Paris')$q$, 'ok');
select pg_temp.check('time zone: only a real one', 'admin', $q$select public.set_my_time_zone('Mars/Olympus')$q$, 'error');
select pg_temp.check('time zone: visitors can''t', 'anon', $q$select public.set_my_time_zone('Europe/Paris')$q$, 'denied');

-- Dashboard layouts: everyone signed in arranges their own Dashboard; it's kept on their profile only.
select pg_temp.check('dashboard layout: anyone signed in saves theirs', 'club', $q$do $d$ begin
  perform public.set_my_dashboard_layout('[{"id":"scrapbook"},{"id":"counts","half":true},{"id":"welcome","hidden":true}]');
  if (select dashboard_layout -> 1 ->> 'id' from public.profiles where id = auth.uid()) is distinct from 'counts' then raise exception 'not saved'; end if;
end $d$$q$, 'ok');
select pg_temp.check('dashboard layout: back to the usual one', 'factory', $q$do $d$ begin
  perform public.set_my_dashboard_layout('[{"id":"tasks"}]');
  perform public.set_my_dashboard_layout(null);
  if (select dashboard_layout from public.profiles where id = auth.uid()) is not null then raise exception 'not reset'; end if;
end $d$$q$, 'ok');
select pg_temp.check('dashboard layout: only a list of sections', 'admin', $q$select public.set_my_dashboard_layout('{"id":"notes"}')$q$, 'error');
select pg_temp.check('dashboard layout: only known settings', 'admin', $q$select public.set_my_dashboard_layout('[{"id":"notes","colour":"red"}]')$q$, 'error');
select pg_temp.check('dashboard layout: settings are on or off', 'admin', $q$select public.set_my_dashboard_layout('[{"id":"notes","half":"yes"}]')$q$, 'error');
select pg_temp.check('dashboard layout: count blocks are a list', 'admin', $q$select public.set_my_dashboard_layout('[{"id":"counts","tiles":["orders","open_leads"]}]')$q$, 'ok');
select pg_temp.check('dashboard layout: count blocks are names', 'admin', $q$select public.set_my_dashboard_layout('[{"id":"counts","tiles":"orders"}]')$q$, 'error');
select pg_temp.check('dashboard layout: count blocks are names, not numbers', 'admin', $q$select public.set_my_dashboard_layout('[{"id":"counts","tiles":[1]}]')$q$, 'error');
select pg_temp.check('dashboard layout: visitors can''t', 'anon', $q$select public.set_my_dashboard_layout('[]')$q$, 'denied');

-- The lists' summary columns (list_summaries) count with each user's own access, each digit one count. Order A has
-- 1 piece of item X and has shipped: still open for its organization (neither cancelled nor archived), which also has
-- 1 club account and a default contact with an email, but no longer open for factory A.
select pg_temp.check('list summaries: an order''s pieces, and whether it has a contact email', 'admin', $q$select format('%s%s', o.pieces, public.order_has_contact_email(o)::int) from public.orders o where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '11');
select pg_temp.check('list summaries: a factory doesn''t learn about the club''s contacts', 'factory', $q$select format('%s%s', o.pieces, public.order_has_contact_email(o)::int) from public.orders o where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '10');
select pg_temp.check('list summaries: a factory can''t set an order''s piece count', 'factory', $q$update public.orders set pieces = 5 where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
-- Its accounts are the club and the dealer linked to it (an account counts whatever its access level).
select pg_temp.check('list summaries: an organization''s orders, open orders and accounts', 'admin', $q$select format('%s%s%s', public.organization_order_count(o), public.organization_open_order_count(o), public.organization_account_count(o)) from public.organizations o where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, '112');
select pg_temp.check('organization counts: the same counts, every organization in one request', 'admin', $q$select format('%s%s%s', order_count, open_order_count, account_count) from public.organization_counts() where organization_id = '0000ace5-0000-4000-8000-0000000b0001'$q$, '112');
select pg_temp.check('organization counts: a club counts no other organization', 'club', $q$select count(*) from public.organization_counts() where organization_id <> '0000ace5-0000-4000-8000-0000000b0001'$q$, '0');
select pg_temp.check('organization counts: a club counts only the orders and accounts it can see', 'club', $q$select format('%s%s%s', order_count, open_order_count, account_count) from public.organization_counts()$q$, '111');
select pg_temp.check('organization counts: a club of another organization doesn''t count it', 'club_b', $q$select count(*) from public.organization_counts() where organization_id = '0000ace5-0000-4000-8000-0000000b0001'$q$, '0');
select pg_temp.check('organization counts: visitors can''t', 'anon', $q$select count(*) from public.organization_counts()$q$, 'denied');
select pg_temp.check('list summaries: a factory''s orders and open orders', 'admin', $q$select format('%s%s', public.factory_order_count(f), public.factory_open_order_count(f)) from public.factories f where id = '0000ace5-0000-4000-8000-0000000f0001'$q$, '10');
select pg_temp.check('list summaries: an item''s orders and pieces', 'admin', $q$select format('%s%s', public.item_order_count(i), public.item_pieces(i)) from public.items i where id = '0000ace5-0000-4000-8000-0000000e0001'$q$, '11');
select pg_temp.check('order lists: admins search an order by its organization and factory', 'admin', $q$select format('%s%s', (search_text like '%access test organization%')::int, (search_text like '%access test factory a%')::int) from public.order_list where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '11');
select pg_temp.check('order lists: a factory can''t search or sort by the club''s organization', 'factory', $q$select format('%s%s', (search_text like '%access test organization%')::int, (sort_organization is null)::int) from public.order_list where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '01');
select pg_temp.check('order lists: numbers in IDs sort by value', 'factory', $q$select ('ACCESS_2' collate public.natural_sort < 'access_10' collate public.natural_sort)::int$q$, '1');
select pg_temp.check('order lists: a factory lists only its own orders', 'factory', $q$select count(*) from public.order_list$q$, '1');
select pg_temp.check('order lists: the lists have each order''s add-ons', 'factory', $q$select count(*) from public.order_list where addon_ids = '{}'$q$, '1');
select pg_temp.check('order lists: the lists have the delivery details that say an order is ready to send', 'admin', $q$select count(*) from public.order_list l join public.orders o using (id) where (l.delivery_name, l.delivery_phone, l.delivery_address_line1, l.delivery_city, l.delivery_country) is not distinct from (o.delivery_name, o.delivery_phone, o.delivery_address_line1, o.delivery_city, o.delivery_country) and o.id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '1');
select pg_temp.check('order lists: a club of another organization lists none', 'club_b', $q$select count(*) from public.order_list$q$, '0');
select pg_temp.check('order lists: visitors can''t', 'anon', $q$select count(*) from public.order_list$q$, 'denied');
select pg_temp.check('order counts: a factory counts only its own orders', 'factory', $q$select public.my_order_counts()->>'orders'$q$, '1');
select pg_temp.check('order counts: a club counts only their organization''s orders', 'club', $q$select public.my_order_counts()->>'orders'$q$, '1');
select pg_temp.check('order counts: a club of another organization counts none', 'club_b', $q$select public.my_order_counts()->>'orders'$q$, '0');
select pg_temp.check('order counts: visitors can''t', 'anon', $q$select public.my_order_counts()$q$, 'denied');
select pg_temp.check('factory order counts: admins count a factory''s orders', 'admin', $q$select public.factory_order_counts('0000ace5-0000-4000-8000-0000000f0001')->>'orders'$q$, '1');
select pg_temp.check('factory order counts: a factory counts its own orders', 'factory', $q$select public.factory_order_counts('0000ace5-0000-4000-8000-0000000f0001')->>'orders'$q$, '1');
select pg_temp.check('factory order counts: another factory counts none of them', 'factory_b', $q$select public.factory_order_counts('0000ace5-0000-4000-8000-0000000f0001')->>'orders'$q$, '0');
select pg_temp.check('factory order counts: visitors can''t', 'anon', $q$select public.factory_order_counts('0000ace5-0000-4000-8000-0000000f0001')$q$, 'denied');

-- Bug reports. The club reported A and C (C is already fixed), club_b reported B. A has a note from the
-- admin for the club, and an admins-only note. Added here, after the admin-only tables' checks, as the
-- club sees their own report's notes.
insert into public.bug_reports (id, title, description, reported_by) values
  ('0000ace5-0000-4000-8000-0000000b1001', 'Access test bug A', 'Broken', pg_temp.user_id('club')),
  ('0000ace5-0000-4000-8000-0000000b1002', 'Access test bug B', 'Broken', pg_temp.user_id('club_b')),
  ('0000ace5-0000-4000-8000-0000000b1003', 'Access test bug C', 'Broken', pg_temp.user_id('club'));
update public.bug_reports set status = 'fixed', resolution = 'Fixed' where id = '0000ace5-0000-4000-8000-0000000b1003';
insert into public.notes (bug_report_id, body, created_by, admins_only) values
  ('0000ace5-0000-4000-8000-0000000b1001', 'Which page?', pg_temp.user_id('admin'), false),
  ('0000ace5-0000-4000-8000-0000000b1001', 'Between admins', pg_temp.user_id('admin'), true);

-- How many emails of a kind are waiting for a report (the outbox is for admins only).
create function pg_temp.bug_emails(bug uuid, kind text) returns int language sql security definer as $f$
  select count(*)::int from public.email_outbox o where o.bug_report_id = bug and o.kind = bug_emails.kind and o.status = 'pending';
$f$;
create function pg_temp.bug_status(bug uuid) returns text language sql security definer as $f$
  select status from public.bug_reports where id = bug;
$f$;
-- The club answers on A (waiting for them since the admin's note): the admins are emailed, and it's back to New.
create function pg_temp.bug_reply() returns int language plpgsql as $f$
begin
  insert into public.notes (bug_report_id, body) values ('0000ace5-0000-4000-8000-0000000b1001', 'The order page');
  return (pg_temp.bug_emails('0000ace5-0000-4000-8000-0000000b1001', 'bug_note_from_reporter') > 0
          and pg_temp.bug_status('0000ace5-0000-4000-8000-0000000b1001') = 'new')::int;
end $f$;
-- The admin marks B fixed: club_b is emailed.
create function pg_temp.bug_fix() returns int language plpgsql as $f$
begin
  update public.bug_reports set status = 'fixed', resolution = 'Fixed it', fixed_in = '9.9.9' where id = '0000ace5-0000-4000-8000-0000000b1002';
  return pg_temp.bug_emails('0000ace5-0000-4000-8000-0000000b1002', 'bug_closed');
end $f$;

select pg_temp.check('bug_reports: admin sees every report', 'admin', $q$select count(*) from public.bug_reports where id::text like '0000ace5-%'$q$, '3');
select pg_temp.check('bug_reports: sees only their own', 'club', $q$select count(*) from public.bug_reports$q$, '2');
select pg_temp.check('bug_reports: sees only their own', 'club_b', $q$select count(*) from public.bug_reports$q$, '1');
select pg_temp.check('bug_reports: sees none', 'factory', $q$select count(*) from public.bug_reports$q$, '0');
select pg_temp.check('bug_reports: visitors can''t', 'anon', $q$select count(*) from public.bug_reports$q$, 'denied');
select pg_temp.check('bug_reports: anyone signed in reports one, in their own name', 'factory', $q$with x as (insert into public.bug_reports (title, description, reported_by) values ('x', 'y', '0000ace5-0000-4000-8000-000000000001') returning reported_by, status) select count(*) from x where reported_by = '0000ace5-0000-4000-8000-000000000002' and status = 'new'$q$, '1');
select pg_temp.check('bug_reports: visitors can''t report', 'anon', $q$insert into public.bug_reports (title, description) values ('x', 'y')$q$, 'denied');
select pg_temp.check('bug_reports: anyone signed in suggests a feature', 'club', $q$with x as (insert into public.bug_reports (title, description, kind) values ('x', 'y', 'feature') returning kind) select count(*) from x where kind = 'feature'$q$, '1');
select pg_temp.check('bug_reports: a report is a bug or a suggestion, nothing else', 'club', $q$insert into public.bug_reports (title, description, kind) values ('x', 'y', 'idea')$q$, 'error');
-- Bug numbers: every new report gets the next number, whoever sends it, keeps it, and its emails link by it.
select pg_temp.check('bug numbers: a club''s new report gets one', 'club', $q$with x as (insert into public.bug_reports (title, description) values ('x', 'y') returning number) select count(*) from x where number is not null$q$, '1');
select pg_temp.check('bug numbers: a factory''s new suggestion gets one', 'factory', $q$with x as (insert into public.bug_reports (title, description, kind) values ('x', 'y', 'feature') returning number) select count(*) from x where number is not null$q$, '1');
select pg_temp.check('bug numbers: no two reports share one', 'admin', $q$select count(*) from (select number from public.bug_reports group by number having count(*) > 1) d$q$, '0');
select pg_temp.check('bug numbers: a report keeps its number', 'admin', $q$with u as (update public.bug_reports set number = number + 100000 where id = '0000ace5-0000-4000-8000-0000000b1002' returning number) select count(*) from u where u.number < 100000$q$, '1');
create function pg_temp.bug_email_number() returns bigint language sql security definer as $f$
  select count(*) from public.bug_reports b where b.id = '0000ace5-0000-4000-8000-0000000b1002'
    and (private.bug_email_details(b.id, null, b.reported_by) ->> 'bug_number')::bigint = b.number;
$f$;
select pg_temp.check('bug numbers: the emails link by number', 'admin', 'select pg_temp.bug_email_number()', '1');
-- Screenshots on bug reports: added by the reporter or an admin, seen by whoever sees the report.
select pg_temp.check('bug pictures: the reporter adds one to their report', 'club', $q$with x as (insert into public.files (bug_report_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000b1001', 's.png', 'image/png', 10, auth.uid()) returning 1) select count(*) from x$q$, '1');
select pg_temp.check('bug pictures: not to someone else''s report', 'club', $q$insert into public.files (bug_report_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000b1002', 's.png', 'image/png', 10, auth.uid())$q$, 'denied');
select pg_temp.check('bug pictures: an admin adds one to any report', 'admin', $q$with x as (insert into public.files (bug_report_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000b1002', 's.png', 'image/png', 10, auth.uid()) returning 1) select count(*) from x$q$, '1');
-- Files on bug reports (bug_report_files migration): documents too, with their path's extension; only on bug reports.
select pg_temp.check('bug files: the reporter adds a spreadsheet, stored as .xlsx', 'club', $q$with x as (insert into public.files (bug_report_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000b1001', 'Sizes.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 10, auth.uid()) returning path) select count(*) from x where path like 'bug-reports/0000ace5-0000-4000-8000-0000000b1001/%.xlsx'$q$, '1');
select pg_temp.check('bug files: a PDF and a CSV too', 'admin', $q$with x as (insert into public.files (bug_report_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000b1002', 'a.pdf', 'application/pdf', 10, auth.uid()), ('0000ace5-0000-4000-8000-0000000b1002', 'a.csv', 'text/csv', 10, auth.uid()) returning path) select count(*) filter (where path like '%.pdf') + 10 * count(*) filter (where path like '%.csv') from x$q$, '11');
select pg_temp.check('bug files: not a web page', 'admin', $q$insert into public.files (bug_report_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000b1002', 'a.html', 'text/html', 10, auth.uid())$q$, 'error');
select pg_temp.check('bug files: no documents as an item image', 'admin', $q$insert into public.files (item_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000e0001', 'a.pdf', 'application/pdf', 10, auth.uid())$q$, 'error');
select pg_temp.check('bug pictures: a factory can''t add one', 'factory', $q$insert into public.files (bug_report_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000b1001', 's.png', 'image/png', 10, auth.uid())$q$, 'denied');
insert into public.files (id, bug_report_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000b2001', '0000ace5-0000-4000-8000-0000000b1001', 'a.png', 'image/png', 10);
select pg_temp.check('bug pictures: the reporter sees theirs', 'club', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000b2001'$q$, '1');
select pg_temp.check('bug pictures: an admin sees them', 'admin', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000b2001'$q$, '1');
select pg_temp.check('bug pictures: others don''t', 'club_b', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000b2001'$q$, '0');
select pg_temp.check('bug pictures: the reporter can''t remove them', 'club', $q$with x as (delete from public.files where id = '0000ace5-0000-4000-8000-0000000b2001' returning 1) select count(*) from x$q$, '0');
-- Gone again, so the pictures checks below count only theirs.
delete from public.files where id = '0000ace5-0000-4000-8000-0000000b2001';
select pg_temp.check('bug_reports: a new report emails the admins', 'admin', $q$select (pg_temp.bug_emails('0000ace5-0000-4000-8000-0000000b1002', 'bug_reported') > 0)::int$q$, '1');
select pg_temp.check('bug_reports: can''t mark their own fixed', 'club', $q$update public.bug_reports set status = 'fixed', resolution = 'x' where id = '0000ace5-0000-4000-8000-0000000b1001'$q$, 'denied');
select pg_temp.check('bug_reports: can''t change someone else''s', 'club', $q$with x as (update public.bug_reports set status = 'new' where id = '0000ace5-0000-4000-8000-0000000b1002' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('bug_reports: reopens their fixed report', 'club', $q$with x as (update public.bug_reports set status = 'new' where id = '0000ace5-0000-4000-8000-0000000b1003' returning resolution) select count(*) from x where resolution is null$q$, '1');
select pg_temp.check('bug_reports: can''t edit it while reopening', 'club', $q$update public.bug_reports set status = 'new', title = 'x' where id = '0000ace5-0000-4000-8000-0000000b1003'$q$, 'denied');
select pg_temp.check('bug_reports: can''t turn their report into a suggestion', 'club', $q$update public.bug_reports set kind = 'feature' where id = '0000ace5-0000-4000-8000-0000000b1001'$q$, 'denied');
select pg_temp.check('bug_reports: admins can turn a report into a suggestion', 'admin', $q$with x as (update public.bug_reports set kind = 'feature' where id = '0000ace5-0000-4000-8000-0000000b1002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('bug_reports: can''t delete their own', 'club', $q$with x as (delete from public.bug_reports returning 1) select count(*) from x$q$, '0');
select pg_temp.check('bug_reports: closing needs a note', 'admin', $q$update public.bug_reports set status = 'closed' where id = '0000ace5-0000-4000-8000-0000000b1002'$q$, 'error');
select pg_temp.check('bug_reports: marking it fixed emails the person who reported it', 'admin', $q$select pg_temp.bug_fix()$q$, '1');
select pg_temp.check('bug_reports: an admin''s note made it wait for them', 'club', $q$select (status = 'waiting')::int from public.bug_reports where id = '0000ace5-0000-4000-8000-0000000b1001'$q$, '1');
select pg_temp.check('bug_reports: their answer emails the admins and moves it on', 'club', $q$select pg_temp.bug_reply()$q$, '1');
select pg_temp.check('notes: reads their report''s notes, but not admins-only ones', 'club', $q$select count(*) from public.notes where bug_report_id = '0000ace5-0000-4000-8000-0000000b1001'$q$, '1');
select pg_temp.check('notes: admin reads every note on a report', 'admin', $q$select count(*) from public.notes where bug_report_id = '0000ace5-0000-4000-8000-0000000b1001'$q$, '2');
select pg_temp.check('notes: can''t read notes on someone else''s report', 'club_b', $q$select count(*) from public.notes where bug_report_id is not null$q$, '0');
select pg_temp.check('notes: can''t write admins-only notes', 'club', $q$insert into public.notes (bug_report_id, body, admins_only) values ('0000ace5-0000-4000-8000-0000000b1001', 'x', true)$q$, 'denied');
select pg_temp.check('notes: can''t add to someone else''s report', 'club', $q$insert into public.notes (bug_report_id, body) values ('0000ace5-0000-4000-8000-0000000b1002', 'x')$q$, 'denied');
select pg_temp.check('notes: admins-only notes are for bug reports alone', 'admin', $q$insert into public.notes (lead_id, body, admins_only) values ('0000ace5-0000-4000-8000-0000000b0004', 'x', true)$q$, 'error');

-- Dealer, Athlete, Marketing and Designer accounts: nothing beyond their own profile and bug reports until MARGEN decides
-- what each sees (Marketing's athletes and their notes are checked below). After the bug reports above, so there are
-- reports by other people they mustn't see.
do $$
declare
  t text;
  who text;
begin
  foreach who in array array['dealer', 'athlete', 'marketing', 'designer'] loop
    foreach t in array array['app_errors', 'athlete_events', 'athletes', 'availability_blocks', 'bug_reports', 'contacts', 'email_outbox',
                             'factories', 'factory_contacts', 'items', 'leads', 'meeting_proposals', 'notes', 'order_events',
                             'order_items', 'order_request_lines', 'order_requests', 'orders', 'organization_contacts',
                             'organizations', 'project_delegates', 'projects', 'tasks'] loop
      continue when who = 'marketing' and t in ('athlete_events', 'athletes', 'notes', 'contacts', 'availability_blocks', 'meeting_proposals',
                                                'projects', 'tasks', 'project_delegates');
      -- Designers and Dealers use Availability (checked above).
      continue when who in ('designer', 'dealer') and t in ('availability_blocks', 'meeting_proposals');
      perform pg_temp.check(t || ': new roles see nothing', who, format('select count(*) from public.%I', t), '0');
    end loop;
    perform pg_temp.check('profiles: new roles see only their own', who, 'select count(*) from public.profiles', '1');
    perform pg_temp.check('profiles: new roles can''t make themselves admin', who,
      format($q$with x as (update public.profiles set role = 'admin' where id = %L returning 1) select count(*) from x$q$, pg_temp.user_id(who)), '0');
    perform pg_temp.check('orders: new roles can''t add', who, $q$insert into public.orders (margen_order_id) values ('ACCESS-NEW-ROLE')$q$, 'denied');
    perform pg_temp.check('contacts: new roles can''t add', who, $q$insert into public.contacts (first_name, last_name) values ('A', 'B')$q$, 'denied');
    perform pg_temp.check('bug_reports: new roles report one in their own name', who,
      format($q$with x as (insert into public.bug_reports (title, description) values ('x', 'y') returning reported_by) select count(*) from x where reported_by = %L$q$, pg_temp.user_id(who)), '1');
  end loop;
end $$;

-- Marketing accounts: every athlete, adding and editing them, and reading and adding their notes; no deleting athletes,
-- only their own notes. The test's owner adds a note about the test athlete in the admin's name, signed out for a
-- moment so it isn't in the signed-in user's name.
create function pg_temp.add_owner_athlete_note() returns void language plpgsql security definer as $f$
declare
  claims text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims', '', true);
  insert into public.notes (athlete_id, body, created_by) values ('0000ace5-0000-4000-8000-0000000b0003', 'Admin athlete note', pg_temp.user_id('admin'));
  perform set_config('request.jwt.claims', claims, true);
end $f$;
-- How many athlete notes the signed-in user sees once the owner's note is there.
create function pg_temp.athlete_notes_seen() returns int language plpgsql as $f$
begin
  perform pg_temp.add_owner_athlete_note();
  return (select count(*) from public.notes where athlete_id = '0000ace5-0000-4000-8000-0000000b0003');
end $f$;
-- The signed-in user adds an athlete note, then deletes athlete notes: 1 per own note deleted, 10 per note by someone else.
create function pg_temp.delete_athlete_notes() returns int language plpgsql as $f$
declare
  own int;
  others int;
begin
  perform pg_temp.add_owner_athlete_note();
  insert into public.notes (athlete_id, body) values ('0000ace5-0000-4000-8000-0000000b0003', 'Mine');
  with x as (delete from public.notes where athlete_id is not null and created_by = auth.uid() returning 1) select count(*) into own from x;
  with x as (delete from public.notes where athlete_id is not null returning 1) select count(*) into others from x;
  return own + 10 * others;
end $f$;
-- The signed-in user adds an athlete note: 1 when it's in their name and every admin with an email gets an email.
create function pg_temp.marketing_note_emails() returns int language plpgsql as $f$
declare
  note uuid;
  admins int;
begin
  insert into public.notes (athlete_id, body) values ('0000ace5-0000-4000-8000-0000000b0003', 'From marketing') returning id into note;
  admins := pg_temp.admins_with_email();
  return (select (n.created_by = auth.uid() and pg_temp.note_emails(note, 'athlete_note_added') = admins)::int
          from public.notes n where n.id = note);
end $f$;
-- The signed-in athlete saves their page with clubs, sponsors and status: 1 when clubs and sponsors changed, 10 when
-- status did too (it mustn't: status is MARGEN's).
create function pg_temp.athlete_sets_margen_fields() returns int language plpgsql as $f$
begin
  perform public.save_athlete('0000ace5-0000-4000-8000-0000000b0003', '{"first_name":"Access","last_name":"Test"}',
                              '{"clubs":["Mine"],"sponsors":["Me"],"status":"former"}');
  return (select (('Mine' = any(clubs) and 'Me' = any(sponsors))::int) + 10 * ((status = 'former')::int) from public.athletes
          where id = '0000ace5-0000-4000-8000-0000000b0003');
end $f$;
-- The signed-in admin deletes the other test athlete: 1 when their contact went with them. Deleting the test athlete's
-- contact on its own is refused (checked below).
create function pg_temp.delete_athlete_and_contact() returns int language plpgsql as $f$
begin
  delete from public.athletes where id = '0000ace5-0000-4000-8000-0000000b0007';
  return (select (count(*) = 0)::int from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0017');
end $f$;
-- Disables the marketing user for a moment, then counts the athletes they still see.
create function pg_temp.disable_marketing() returns void language sql security definer as $f$
  update public.profiles set disabled_at = now() where id = pg_temp.user_id('marketing');
$f$;
create function pg_temp.athletes_seen_when_disabled() returns int language plpgsql as $f$
begin
  perform pg_temp.disable_marketing();
  return (select count(*) from public.athletes);
end $f$;

select pg_temp.check('athletes: marketing sees them all', 'marketing',
  $q$select count(*) from public.athletes where id = '0000ace5-0000-4000-8000-0000000b0003'$q$, '1');
select pg_temp.check('athletes: marketing adds one', 'marketing',
  $q$select count(*) from (select public.save_athlete(null, '{"first_name":"New","last_name":"Athlete","email":"new@access-test.invalid"}', '{"clubs":["Hui Nalu"]}')) x$q$, '1');
select pg_temp.check('athletes: marketing edits one', 'marketing',
  $q$select count(*) from (select public.save_athlete('0000ace5-0000-4000-8000-0000000b0003', '{"first_name":"Access","last_name":"Test","country":"Spain"}', '{}')) x$q$, '1');
select pg_temp.check('contacts: marketing reads an athlete''s contact', 'marketing',
  $q$select count(*) from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0013'$q$, '1');
select pg_temp.check('contacts: marketing reads only athletes'' contacts', 'marketing',
  'select count(*) from public.contacts c where not exists (select 1 from public.athletes a where a.contact_id = c.id)', '0');
select pg_temp.check('contacts: marketing can''t change one directly', 'marketing',
  $q$with x as (update public.contacts set country = 'Spain' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('contacts: marketing can''t delete one', 'marketing',
  $q$with x as (delete from public.contacts returning 1) select count(*) from x$q$, '0');
select pg_temp.check('athletes: marketing can''t make a club''s contact an athlete', 'marketing',
  $q$select public.save_athlete(null, '{"first_name":"A","last_name":"B"}', '{}', '0000ace5-0000-4000-8000-0000000b0002')$q$, 'denied');
select pg_temp.check('athletes: marketing can''t delete one', 'marketing',
  $q$with x as (delete from public.athletes where id = '0000ace5-0000-4000-8000-0000000b0003' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('athletes: a disabled marketing user sees none', 'marketing', 'select pg_temp.athletes_seen_when_disabled()', '0');
select pg_temp.check('athletes: other new roles still see none', 'designer', 'select count(*) from public.athletes', '0');
select pg_temp.check('notes: marketing reads athlete notes', 'marketing', 'select pg_temp.athlete_notes_seen()', '1');
select pg_temp.check('notes: marketing sees no other notes', 'marketing',
  'select count(*) from public.notes where athlete_id is null and task_id is null and project_id is null and social_post_id is null', '0');
select pg_temp.check('notes: marketing''s athlete note emails every admin', 'marketing', 'select pg_temp.marketing_note_emails()', '1');
select pg_temp.check('notes: marketing deletes only their own athlete notes', 'marketing', 'select pg_temp.delete_athlete_notes()', '1');
select pg_temp.check('notes: marketing can''t add a note about an organization', 'marketing',
  $q$insert into public.notes (organization_id, body) values ('0000ace5-0000-4000-8000-0000000b0001', 'x')$q$, 'denied');
select pg_temp.check('notes: marketing can''t add an admins-only athlete note', 'marketing',
  $q$insert into public.notes (athlete_id, body, admins_only) values ('0000ace5-0000-4000-8000-0000000b0003', 'x', true)$q$, 'denied');
select pg_temp.check('notes: designers can''t add athlete notes', 'designer',
  $q$insert into public.notes (athlete_id, body) values ('0000ace5-0000-4000-8000-0000000b0003', 'x')$q$, 'denied');

-- Athlete accounts: the one athlete they're linked to, without notes, which they edit; no other athlete, no adding or
-- deleting athletes, and they can't change their own link. The athlete user was unlinked until now, so the checks above
-- show an unlinked Athlete account sees nothing. A club linked to an athlete still sees none: the link counts only for
-- Athlete accounts.
insert into public.contacts (id, first_name, last_name) values ('0000ace5-0000-4000-8000-0000000b0017', 'Other', 'Athlete');
insert into public.athletes (id, contact_id) values ('0000ace5-0000-4000-8000-0000000b0007', '0000ace5-0000-4000-8000-0000000b0017');
update public.profiles set athlete_id = '0000ace5-0000-4000-8000-0000000b0003' where id = pg_temp.user_id('athlete');
update public.profiles set athlete_id = '0000ace5-0000-4000-8000-0000000b0003' where id = pg_temp.user_id('club_b');
create function pg_temp.disable_athlete() returns void language sql security definer as $f$
  update public.profiles set disabled_at = now() where id = pg_temp.user_id('athlete');
$f$;
create function pg_temp.athletes_seen_when_athlete_disabled() returns int language plpgsql as $f$
begin
  perform pg_temp.disable_athlete();
  return (select count(*) from public.athletes);
end $f$;

select pg_temp.check('athletes: an athlete sees only their own', 'athlete',
  $q$select count(*) from public.athletes where id = '0000ace5-0000-4000-8000-0000000b0003'$q$, '1');
select pg_temp.check('athletes: an athlete sees no other athlete', 'athlete',
  $q$select count(*) from public.athletes where id <> '0000ace5-0000-4000-8000-0000000b0003'$q$, '0');
select pg_temp.check('athletes: an athlete edits their own', 'athlete',
  $q$with x as (update public.athletes set jersey_name = 'CHANGED' where id = '0000ace5-0000-4000-8000-0000000b0003' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('athletes: an athlete saves their own details and contact', 'athlete',
  $q$select count(*) from (select public.save_athlete('0000ace5-0000-4000-8000-0000000b0003', '{"first_name":"Changed","last_name":"Test","city":"Hilo"}', '{"top_size":"M"}')) x$q$, '1');
select pg_temp.check('athletes: an athlete changes their own clubs and sponsors, not their status', 'athlete', 'select pg_temp.athlete_sets_margen_fields()', '1');
select pg_temp.check('athletes: an athlete can''t save another', 'athlete',
  $q$select public.save_athlete('0000ace5-0000-4000-8000-0000000b0007', '{"first_name":"A","last_name":"B"}', '{}')$q$, 'denied');
select pg_temp.check('athletes: an athlete can''t save a new one', 'athlete',
  $q$select public.save_athlete(null, '{"first_name":"A","last_name":"B"}', '{}')$q$, 'denied');
select pg_temp.check('contacts: an athlete reads their own contact', 'athlete',
  $q$select count(*) from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0013'$q$, '1');
select pg_temp.check('contacts: an athlete reads no other contact', 'athlete',
  $q$select count(*) from public.contacts where id <> '0000ace5-0000-4000-8000-0000000b0013'$q$, '0');
select pg_temp.check('contacts: an athlete can''t change their contact directly', 'athlete',
  $q$with x as (update public.contacts set city = 'Hilo' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('contacts: an athlete can''t delete their contact', 'athlete',
  $q$with x as (delete from public.contacts returning 1) select count(*) from x$q$, '0');
select pg_temp.check('athletes: an athlete can''t edit another', 'athlete',
  $q$with x as (update public.athletes set jersey_name = 'X' where id = '0000ace5-0000-4000-8000-0000000b0007' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('athletes: an athlete can''t move their page to another athlete''s id', 'athlete',
  $q$update public.athletes set id = '0000ace5-0000-4000-8000-0000000b0008' where id = '0000ace5-0000-4000-8000-0000000b0003'$q$, 'denied');
select pg_temp.check('athletes: an athlete can''t add one', 'athlete',
  $q$insert into public.athletes (contact_id) values ('0000ace5-0000-4000-8000-0000000b0013')$q$, 'denied');
select pg_temp.check('athletes: an athlete can''t delete their own', 'athlete',
  $q$with x as (delete from public.athletes returning 1) select count(*) from x$q$, '0');
select pg_temp.check('notes: an athlete sees no notes, even about themselves', 'athlete', 'select pg_temp.athlete_notes_seen()', '0');
select pg_temp.check('notes: an athlete can''t add one about themselves', 'athlete',
  $q$insert into public.notes (athlete_id, body) values ('0000ace5-0000-4000-8000-0000000b0003', 'x')$q$, 'denied');
select pg_temp.check('profiles: an athlete can''t change their own link', 'athlete',
  format($q$with x as (update public.profiles set athlete_id = '0000ace5-0000-4000-8000-0000000b0007' where id = %L returning 1) select count(*) from x$q$, pg_temp.user_id('athlete')), '0');
select pg_temp.check('profiles: admin links an athlete account', 'admin',
  format($q$with x as (update public.profiles set athlete_id = '0000ace5-0000-4000-8000-0000000b0007' where id = %L returning 1) select count(*) from x$q$, pg_temp.user_id('athlete')), '1');
select pg_temp.check('athletes: a disabled athlete sees none', 'athlete', 'select pg_temp.athletes_seen_when_athlete_disabled()', '0');
select pg_temp.check('athletes: a club linked to an athlete still sees none', 'club_b', 'select count(*) from public.athletes', '0');
select pg_temp.check('orders: a linked athlete still sees none', 'athlete', 'select count(*) from public.orders', '0');

-- Athletes' details. Clubs, sponsors and status are MARGEN's to set.
select pg_temp.check('athletes: an athlete edits their own details', 'athlete',
  $q$with x as (update public.athletes set date_of_birth = '1995-04-01', top_size = 'M', jersey_name = 'ACCESS', disciplines = '{OC1}' where id = '0000ace5-0000-4000-8000-0000000b0003' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('athletes: an athlete changes their own clubs and sponsors', 'athlete',
  $q$with x as (update public.athletes set clubs = '{Mine}', sponsors = '{Me}' where id = '0000ace5-0000-4000-8000-0000000b0003' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('athletes: an athlete can''t change their status', 'athlete',
  $q$update public.athletes set status = 'former' where id = '0000ace5-0000-4000-8000-0000000b0003'$q$, 'denied');
select pg_temp.check('athletes: marketing sets clubs, sponsors and status', 'marketing',
  $q$with x as (update public.athletes set clubs = '{Hui Nalu}', sponsors = '{A,B}', status = 'former' where id = '0000ace5-0000-4000-8000-0000000b0003' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('athletes: an unknown top size is refused', 'admin',
  $q$update public.athletes set top_size = 'XXL' where id = '0000ace5-0000-4000-8000-0000000b0003'$q$, 'error');
select pg_temp.check('athletes: an unknown status is refused', 'admin',
  $q$update public.athletes set status = 'retired' where id = '0000ace5-0000-4000-8000-0000000b0003'$q$, 'error');
select pg_temp.check('athletes: deleting one deletes their contact', 'admin', 'select pg_temp.delete_athlete_and_contact()', '1');
select pg_temp.check('contacts: an athlete''s contact can''t be deleted on its own', 'admin',
  $q$delete from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0013'$q$, 'error');
select pg_temp.check('athletes: admin makes a club''s contact an athlete', 'admin',
  $q$select count(*) from (select public.save_athlete(null, '{"first_name":"Access","last_name":"Contact"}', '{}', '0000ace5-0000-4000-8000-0000000b0002')) x$q$, '1');
select pg_temp.check('athletes: a contact can''t be two athletes', 'admin',
  $q$select public.save_athlete(null, '{"first_name":"A","last_name":"B"}', '{}', '0000ace5-0000-4000-8000-0000000b0013')$q$, 'error');
select pg_temp.check('organizations: an athlete still reads none', 'athlete', 'select count(*) from public.organizations', '0');
select pg_temp.check('organizations: marketing still reads none', 'marketing', 'select count(*) from public.organizations', '0');

-- Events. Event 1 was added by no one in particular and both test athletes go to it; event 2 was added by the dealer.
insert into public.events (id, name, event_date, country, created_by) values
  ('0000ace5-0000-4000-8000-0000000e0001', 'Access test race', '2027-05-01', 'United States', null),
  ('0000ace5-0000-4000-8000-0000000e0002', 'Dealer test race', '2027-06-01', 'French Polynesia', pg_temp.user_id('dealer'));
insert into public.event_athletes (event_id, athlete_id) values
  ('0000ace5-0000-4000-8000-0000000e0001', '0000ace5-0000-4000-8000-0000000b0003'),
  ('0000ace5-0000-4000-8000-0000000e0001', '0000ace5-0000-4000-8000-0000000b0007');

do $$
declare who text;
begin
  foreach who in array array['admin', 'marketing', 'athlete', 'dealer', 'club'] loop
    perform pg_temp.check('events: ' || who || ' sees them', who,
      $q$select count(*) from public.events where id in ('0000ace5-0000-4000-8000-0000000e0001', '0000ace5-0000-4000-8000-0000000e0002')$q$, '2');
    perform pg_temp.check('events: ' || who || ' adds one', who,
      $q$with x as (insert into public.events (name, event_date) values ('New race', '2027-07-01') returning 1) select count(*) from x$q$, '1');
  end loop;
  foreach who in array array['anon', 'factory', 'designer'] loop
    perform pg_temp.check('events: ' || who || ' sees none', who, 'select count(*) from public.events', '0');
  end loop;
  foreach who in array array['anon', 'club', 'factory', 'designer'] loop
    perform pg_temp.check('event_athletes: ' || who || ' sees none', who, 'select count(*) from public.event_athletes', '0');
  end loop;
  foreach who in array array['factory', 'designer'] loop
    perform pg_temp.check('events: ' || who || ' can''t add', who, $q$insert into public.events (name, event_date) values ('X', '2027-07-01')$q$, 'denied');
  end loop;
end $$;
select pg_temp.check('events: an event can''t be added in someone else''s name', 'dealer',
  format($q$insert into public.events (name, event_date, created_by) values ('X', '2027-07-01', %L)$q$, pg_temp.user_id('admin')), 'denied');
select pg_temp.check('events: a blank name is refused', 'admin', $q$insert into public.events (name, event_date) values ('  ', '2027-07-01')$q$, 'error');

-- Someone other than an admin adding an event emails every admin, to check it; an admin adding one emails no one.
create function pg_temp.event_added_emails(e uuid) returns bigint language sql security definer as $f$
  select count(*) from public.email_outbox o where o.kind = 'event_added' and o.event_id = e
$f$;
create function pg_temp.admins_emailed(e uuid) returns int language sql security definer as $f$
  select (pg_temp.event_added_emails(e) = (select count(*) from public.profiles p where p.role = 'admin' and p.disabled_at is null
                                              and coalesce(btrim(p.email), '') <> '') and pg_temp.event_added_emails(e) > 0)::int
$f$;
create function pg_temp.add_emailed_event(race text) returns int language plpgsql as $f$
declare e uuid;
begin
  insert into public.events (name, event_date) values (race, '2027-08-01') returning id into e;
  return pg_temp.admins_emailed(e);
end $f$;
select pg_temp.check('events: a club adding one emails every admin', 'club', $q$select pg_temp.add_emailed_event('Club race')$q$, '1');
select pg_temp.check('events: an athlete adding one emails every admin', 'athlete', $q$select pg_temp.add_emailed_event('Athlete race')$q$, '1');
select pg_temp.check('events: an admin adding one emails no one', 'admin', $q$select pg_temp.add_emailed_event('Admin race')$q$, '0');
select pg_temp.check('events: an end date can''t be before the start', 'admin',
  $q$insert into public.events (name, event_date, end_date) values ('X', '2027-07-02', '2027-07-01')$q$, 'error');
select pg_temp.check('events: a club adds one lasting several days', 'club',
  $q$with x as (insert into public.events (name, event_date, end_date) values ('Long race', '2027-07-01', '2027-07-04') returning 1) select count(*) from x$q$, '1');
select pg_temp.check('events: the search says when an event ends', 'admin', $q$do $d$
declare e uuid;
begin
  insert into public.events (name, event_date, end_date) values ('Access long race', '2027-07-01', '2027-07-04') returning id into e;
  if (select s.detail ->> 'end' from public.search_everything('Access long race', 5) s where s.id = e) is distinct from '2027-07-04' then
    raise exception 'no end date';
  end if;
end $d$$q$, 'ok');
select pg_temp.check('events: a club edits the event it added', 'club', $q$do $d$
declare e uuid;
begin
  insert into public.events (name, event_date) values ('Club race', '2027-08-01') returning id into e;
  update public.events set name = 'Club race renamed' where id = e;
  if not found then raise exception 'not changed'; end if;
end $d$$q$, 'ok');
select pg_temp.check('events: a club can''t edit someone else''s event', 'club',
  $q$with x as (update public.events set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000e0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('events: a club can''t delete', 'club', 'with x as (delete from public.events returning 1) select count(*) from x', '0');
-- A club's order request keeps its race's event, and the order made from it is linked to it.
select pg_temp.check('events: an order request keeps its event, and the order gets it', 'admin', $q$do $d$
declare made uuid;
begin
  perform public.submit_order_request('Club', 'Name', 'access-event@example.invalid', '', '', '',
    '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 1}]', '', '{}', null, null, null,
    '0000ace5-0000-4000-8000-0000000e0001');
  if (select r.race_name from public.order_requests r where r.email = 'access-event@example.invalid') is distinct from 'Access test race' then
    raise exception 'the request didn''t copy the race';
  end if;
  made := public.convert_order_request((select id from public.order_requests where email = 'access-event@example.invalid'), 'ACCESS_EVENT');
  if (select o.event_id from public.orders o where o.id = made) is distinct from '0000ace5-0000-4000-8000-0000000e0001' then
    raise exception 'the order isn''t linked to the event';
  end if;
end $d$$q$, 'ok');
select pg_temp.check('events: a dealer edits the event they added', 'dealer',
  $q$with x as (update public.events set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000e0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('events: a dealer can''t edit someone else''s event', 'dealer',
  $q$with x as (update public.events set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000e0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('events: an athlete can''t edit someone else''s event', 'athlete',
  $q$with x as (update public.events set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000e0002' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('events: marketing edits any event', 'marketing',
  $q$with x as (update public.events set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000e0002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('events: marketing can''t delete', 'marketing', 'with x as (delete from public.events returning 1) select count(*) from x', '0');
select pg_temp.check('events: a dealer can''t delete, even their own', 'dealer', 'with x as (delete from public.events returning 1) select count(*) from x', '0');
select pg_temp.check('events: admin deletes', 'admin',
  $q$with x as (delete from public.events where id = '0000ace5-0000-4000-8000-0000000e0002' returning 1) select count(*) from x$q$, '1');

select pg_temp.check('event_athletes: marketing sees who goes', 'marketing',
  $q$select count(*) from public.event_athletes where event_id = '0000ace5-0000-4000-8000-0000000e0001'$q$, '2');
select pg_temp.check('event_athletes: an athlete sees only their own', 'athlete', 'select count(*) from public.event_athletes', '1');
select pg_temp.check('event_athletes: a dealer sees no one', 'dealer', 'select count(*) from public.event_athletes', '0');
-- Athletes see everyone who's going, by name and flag only, through event_going; nobody else gets anything from it.
select pg_temp.check('event_going: an athlete sees everyone going', 'athlete',
  $q$select count(*) from public.event_going() where event_id = '0000ace5-0000-4000-8000-0000000e0001' and first_name is not null$q$, '2');
select pg_temp.check('event_going: only names, the flag and the small photo', 'athlete',
  $q$select count(distinct k) from public.event_going() g, jsonb_object_keys(to_jsonb(g)) k where k not in ('event_id', 'athlete_id', 'first_name', 'last_name', 'home', 'small_photo_id')$q$, '0');
select pg_temp.check('event_going: the flag is one of four, never the place itself', 'athlete',
  $q$select count(*) from public.event_going() where home not in ('hawaii', 'tahiti', 'usa', 'fiji')$q$, '0');
select pg_temp.check('event_going: another athlete''s record stays closed', 'athlete',
  $q$select count(*) from public.athletes a join public.event_going() g on g.athlete_id = a.id where a.id <> '0000ace5-0000-4000-8000-0000000b0003'$q$, '0');
select pg_temp.check('event_going: another athlete''s contact stays closed', 'athlete', 'select count(*) from public.contacts', '1');
do $$
declare who text;
begin
  foreach who in array array['admin', 'marketing', 'dealer', 'club', 'factory', 'designer'] loop
    perform pg_temp.check('event_going: ' || who || ' gets nothing', who, 'select count(*) from public.event_going()', '0');
  end loop;
end $$;
select pg_temp.check('event_going: signed out is refused', 'anon', 'select count(*) from public.event_going()', 'denied');
select pg_temp.check('event_athletes: an athlete can''t take another athlete off', 'athlete',
  $q$with x as (delete from public.event_athletes where athlete_id = '0000ace5-0000-4000-8000-0000000b0007' returning 1) select count(*) from x$q$, '0');

-- Athlete photos (athlete_photos migration). b0003 is the athlete user's own; b0007 goes to an event; b0008 to none.
insert into public.contacts (id, first_name, last_name) values ('0000ace5-0000-4000-8000-0000000c9008', 'Stay', 'Home');
insert into public.athletes (id, contact_id) values ('0000ace5-0000-4000-8000-0000000b9008', '0000ace5-0000-4000-8000-0000000c9008');
insert into public.files (id, athlete_id, photo_size, name, content_type, size_bytes) values
  ('0000ace5-0000-4000-8000-0000000f3001', '0000ace5-0000-4000-8000-0000000b0003', 'full', 'photo.jpg', 'image/jpeg', 10),
  ('0000ace5-0000-4000-8000-0000000f3002', '0000ace5-0000-4000-8000-0000000b0003', 'small', 'photo-small.jpg', 'image/jpeg', 10),
  ('0000ace5-0000-4000-8000-0000000f7001', '0000ace5-0000-4000-8000-0000000b0007', 'full', 'photo.jpg', 'image/jpeg', 10),
  ('0000ace5-0000-4000-8000-0000000f7002', '0000ace5-0000-4000-8000-0000000b0007', 'small', 'photo-small.jpg', 'image/jpeg', 10),
  ('0000ace5-0000-4000-8000-0000000f8001', '0000ace5-0000-4000-8000-0000000b9008', 'full', 'photo.jpg', 'image/jpeg', 10),
  ('0000ace5-0000-4000-8000-0000000f8002', '0000ace5-0000-4000-8000-0000000b9008', 'small', 'photo-small.jpg', 'image/jpeg', 10);
create function pg_temp.photo_ids() returns uuid[] language sql as $f$
  select array['0000ace5-0000-4000-8000-0000000f3001', '0000ace5-0000-4000-8000-0000000f3002', '0000ace5-0000-4000-8000-0000000f7001',
               '0000ace5-0000-4000-8000-0000000f7002', '0000ace5-0000-4000-8000-0000000f8001', '0000ace5-0000-4000-8000-0000000f8002']::uuid[]
$f$;
select pg_temp.check('athlete photos: stored in the athlete''s folder', 'admin',
  $q$select count(*) from public.files where path = 'athletes/0000ace5-0000-4000-8000-0000000b0003/photo-small-0000ace5-0000-4000-8000-0000000f3002.jpg'$q$, '1');
select pg_temp.check('athlete photos: an athlete sees only their own pair', 'athlete', 'select count(*) from public.files where athlete_id is not null', '2');
select pg_temp.check('athlete photos: an athlete can''t see another''s full photo', 'athlete',
  $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000f7001'$q$, '0');
select pg_temp.check('athlete photos: going gives an athlete the small photo', 'athlete',
  $q$select count(distinct small_photo_id) from public.event_going() where small_photo_id = '0000ace5-0000-4000-8000-0000000f7002'$q$, '1');
select pg_temp.check('athlete photos: an athlete gets links to small photos of those going only', 'athlete',
  $q$select count(*) from public.going_photo_paths(pg_temp.photo_ids()) where id in ('0000ace5-0000-4000-8000-0000000f3002', '0000ace5-0000-4000-8000-0000000f7002')$q$, '2');
select pg_temp.check('athlete photos: never a full photo, nor one of an athlete going to none', 'athlete',
  $q$select count(*) from public.going_photo_paths(pg_temp.photo_ids()) where id not in ('0000ace5-0000-4000-8000-0000000f3002', '0000ace5-0000-4000-8000-0000000f7002')$q$, '0');
select pg_temp.check('athlete photos: an athlete may change their own', 'athlete',
  $q$select public.can_change_athlete_photo('0000ace5-0000-4000-8000-0000000b0003')::int$q$, '1');
select pg_temp.check('athlete photos: an athlete can''t change another''s', 'athlete',
  $q$select public.can_change_athlete_photo('0000ace5-0000-4000-8000-0000000b0007')::int$q$, '0');
select pg_temp.check('athlete photos: an athlete removes their own, both sizes', 'athlete', $q$do $d$ begin
  perform public.remove_athlete_photo('0000ace5-0000-4000-8000-0000000b0003');
  if exists (select 1 from public.files where athlete_id = '0000ace5-0000-4000-8000-0000000b0003') then raise exception 'still there'; end if;
end $d$$q$, 'ok');
select pg_temp.check('athlete photos: an athlete can''t remove another''s', 'athlete',
  $q$select public.remove_athlete_photo('0000ace5-0000-4000-8000-0000000b0007')$q$, 'denied');
select pg_temp.check('athlete photos: one size can''t be deleted on its own', 'admin',
  $q$with x as (delete from public.files where id = '0000ace5-0000-4000-8000-0000000f7002' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('athlete photos: removing is in the history', 'marketing', $q$do $d$ begin
  perform public.remove_athlete_photo('0000ace5-0000-4000-8000-0000000b0007');
  if not exists (select 1 from public.athlete_events where athlete_id = '0000ace5-0000-4000-8000-0000000b0007'
                   and changes -> 'photo' = '{"from": true, "to": false}' and changed_by = auth.uid()) then raise exception 'not recorded'; end if;
end $d$$q$, 'ok');
do $$
declare who text;
begin
  foreach who in array array['admin', 'marketing'] loop
    perform pg_temp.check('athlete photos: ' || who || ' sees every photo', who, 'select count(*) from public.files where id = any(pg_temp.photo_ids())', '6');
    perform pg_temp.check('athlete photos: ' || who || ' may change any', who,
      $q$select public.can_change_athlete_photo('0000ace5-0000-4000-8000-0000000b9008')::int$q$, '1');
  end loop;
  foreach who in array array['dealer', 'club', 'factory', 'designer'] loop
    perform pg_temp.check('athlete photos: ' || who || ' sees none', who, 'select count(*) from public.files where athlete_id is not null', '0');
    perform pg_temp.check('athlete photos: ' || who || ' gets no small photo', who, 'select count(*) from public.going_photo_paths(pg_temp.photo_ids())', '0');
    perform pg_temp.check('athlete photos: ' || who || ' can''t remove one', who,
      $q$select public.remove_athlete_photo('0000ace5-0000-4000-8000-0000000b0007')$q$, 'denied');
  end loop;
  -- Only the file service saves one, after checking its real size.
  foreach who in array array['admin', 'marketing', 'athlete', 'dealer', 'club', 'factory', 'designer'] loop
    perform pg_temp.check('athlete photos: ' || who || ' can''t add a row themselves', who,
      $q$insert into public.files (athlete_id, photo_size, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000b0003', 'full', 'x.jpg', 'image/jpeg', 10)$q$, 'denied');
    perform pg_temp.check('athlete photos: ' || who || ' can''t save around the file service', who,
      $q$select public.save_athlete_photo('0000ace5-0000-4000-8000-0000000b0003', auth.uid(), gen_random_uuid(), 10, gen_random_uuid(), 10)$q$, 'denied');
  end loop;
end $$;
select pg_temp.check('athlete photos: signed out gets nothing', 'anon', 'select count(*) from public.going_photo_paths(array[]::uuid[])', 'denied');
do $$
begin
  perform public.save_athlete_photo('0000ace5-0000-4000-8000-0000000b9008', pg_temp.user_id('admin'), '0000ace5-0000-4000-8000-0000000f8003', 10, '0000ace5-0000-4000-8000-0000000f8004', 10);
end $$;
select pg_temp.check('athlete photos: a new photo replaces both sizes', 'admin',
  $q$select count(*) from public.files where athlete_id = '0000ace5-0000-4000-8000-0000000b9008' and id in ('0000ace5-0000-4000-8000-0000000f8003', '0000ace5-0000-4000-8000-0000000f8004')$q$, '2');
select pg_temp.check('athlete photos: the replaced ones are gone', 'admin',
  $q$select count(*) from public.files where id in ('0000ace5-0000-4000-8000-0000000f8001', '0000ace5-0000-4000-8000-0000000f8002')$q$, '0');
select pg_temp.check('athlete photos: deleting the athlete deletes the photo', 'admin', $q$do $d$ begin
  delete from public.athletes where id = '0000ace5-0000-4000-8000-0000000b9008';
  if exists (select 1 from public.files where athlete_id = '0000ace5-0000-4000-8000-0000000b9008') then raise exception 'still there'; end if;
end $d$$q$, 'ok');
-- The pictures checks below count every file.
delete from public.files where athlete_id is not null;
delete from public.athletes where id = '0000ace5-0000-4000-8000-0000000b9008';
select pg_temp.check('event_athletes: an athlete signs up to an event', 'athlete',
  $q$with x as (insert into public.event_athletes (event_id, athlete_id) values ('0000ace5-0000-4000-8000-0000000e0002', '0000ace5-0000-4000-8000-0000000b0003') returning 1) select count(*) from x$q$, '1');
select pg_temp.check('event_athletes: an athlete can''t sign up another athlete', 'athlete',
  $q$insert into public.event_athletes (event_id, athlete_id) values ('0000ace5-0000-4000-8000-0000000e0002', '0000ace5-0000-4000-8000-0000000b0007')$q$, 'denied');
select pg_temp.check('event_athletes: an athlete stops going', 'athlete',
  'with x as (delete from public.event_athletes returning 1) select count(*) from x', '1');
select pg_temp.check('event_athletes: marketing adds an athlete', 'marketing',
  $q$with x as (insert into public.event_athletes (event_id, athlete_id) values ('0000ace5-0000-4000-8000-0000000e0002', '0000ace5-0000-4000-8000-0000000b0007') returning 1) select count(*) from x$q$, '1');
select pg_temp.check('event_athletes: marketing removes an athlete', 'marketing',
  $q$with x as (delete from public.event_athletes where event_id = '0000ace5-0000-4000-8000-0000000e0001' returning 1) select count(*) from x$q$, '2');
select pg_temp.check('event_athletes: a dealer can''t add athletes', 'dealer',
  $q$insert into public.event_athletes (event_id, athlete_id) values ('0000ace5-0000-4000-8000-0000000e0002', '0000ace5-0000-4000-8000-0000000b0007')$q$, 'denied');

-- Athlete history: every change is kept, with who made it, and nobody can write or change it.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('marketing'), 'role', 'authenticated')::text, true);
set local role authenticated;
update public.athletes set sponsors = '{History test}' where id = '0000ace5-0000-4000-8000-0000000b0003';
select public.save_athlete('0000ace5-0000-4000-8000-0000000b0003', '{"first_name":"Access","last_name":"Test","city":"History"}', '{"clubs":["History club"],"sponsors":["History test"]}');
reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.check('athlete_events: adding an athlete is kept', 'admin',
  $q$select count(*) from public.athlete_events where athlete_id = '0000ace5-0000-4000-8000-0000000b0003' and action = 'created'$q$, '1');
select pg_temp.check('athlete_events: a change is kept with who made it', 'marketing',
  format($q$select count(*) from public.athlete_events where athlete_id = '0000ace5-0000-4000-8000-0000000b0003' and action = 'updated' and changed_by = %L and changed_by_name is not null and changes->'sponsors'->'to' = '["History test"]'$q$, pg_temp.user_id('marketing')), '1');
select pg_temp.check('athlete_events: one save of the contact and the athlete is one entry', 'marketing',
  format($q$select count(*) from public.athlete_events where athlete_id = '0000ace5-0000-4000-8000-0000000b0003' and changed_by = %L and changes ? 'city' and changes ? 'clubs'$q$, pg_temp.user_id('marketing')), '1');
select pg_temp.check('athlete_events: the created entry names the athlete', 'admin',
  $q$select count(*) from public.athlete_events where athlete_id = '0000ace5-0000-4000-8000-0000000b0003' and action = 'created' and athlete_name = 'Access Test'$q$, '1');
-- The events an athlete goes to are kept too. The athlete signs up and leaves on their own.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('athlete'), 'role', 'authenticated')::text, true);
set local role authenticated;
insert into public.event_athletes (event_id, athlete_id) values ('0000ace5-0000-4000-8000-0000000e0002', '0000ace5-0000-4000-8000-0000000b0003');
delete from public.event_athletes where event_id = '0000ace5-0000-4000-8000-0000000e0002' and athlete_id = '0000ace5-0000-4000-8000-0000000b0003';
reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.check('athlete_events: signing up to an event and leaving it are kept under the athlete''s name', 'admin',
  format($q$select count(*) from public.athlete_events where athlete_id = '0000ace5-0000-4000-8000-0000000b0003' and changed_by = %L and changed_by_name is not null
            and changes in ('{"event": {"to": "Dealer test race"}}', '{"event": {"from": "Dealer test race"}}')$q$, pg_temp.user_id('athlete')), '2');
select pg_temp.check('athlete_events: an event marketing adds is kept', 'marketing', $q$do $d$ begin
  insert into public.event_athletes (event_id, athlete_id) values ('0000ace5-0000-4000-8000-0000000e0002', '0000ace5-0000-4000-8000-0000000b0007');
  if not exists (select 1 from public.athlete_events where athlete_id = '0000ace5-0000-4000-8000-0000000b0007' and changed_by = auth.uid()
                   and changes = '{"event": {"to": "Dealer test race"}}') then raise exception 'not recorded'; end if;
end $d$$q$, 'ok');
select pg_temp.check('athlete_events: deleting an event is kept once on each athlete who was going', 'admin', $q$do $d$ begin
  delete from public.events where id = '0000ace5-0000-4000-8000-0000000e0001';
  if (select count(*) from public.athlete_events where athlete_id in ('0000ace5-0000-4000-8000-0000000b0003', '0000ace5-0000-4000-8000-0000000b0007') and changed_by = auth.uid()
        and changes = '{"event": {"from": "Access test race", "deleted": true}}') <> 2
     or (select count(*) from public.athlete_events where changed_by = auth.uid() and changes ? 'event' and changed_at = now()) <> 2 then raise exception 'not recorded once each'; end if;
end $d$$q$, 'ok');
select pg_temp.check('athlete_events: an athlete going to events can still be deleted', 'admin', $q$do $d$ begin
  delete from public.athletes where id = '0000ace5-0000-4000-8000-0000000b0007';
  if exists (select 1 from public.event_athletes where athlete_id = '0000ace5-0000-4000-8000-0000000b0007') then raise exception 'still going'; end if;
end $d$$q$, 'ok');
select pg_temp.check('athlete_events: an athlete can''t read their history', 'athlete', 'select count(*) from public.athlete_events', '0');
select pg_temp.check('athlete_events: admin can''t add', 'admin',
  $q$insert into public.athlete_events (athlete_id, athlete_name, action) values ('0000ace5-0000-4000-8000-0000000b0003', 'X', 'updated')$q$, 'denied');
select pg_temp.check('athlete_events: marketing can''t add', 'marketing',
  $q$insert into public.athlete_events (athlete_id, athlete_name, action) values ('0000ace5-0000-4000-8000-0000000b0003', 'X', 'updated')$q$, 'denied');
select pg_temp.check('athlete_events: admin can''t change the history', 'admin', $q$with x as (update public.athlete_events set action = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('athlete_events: marketing can''t delete the history', 'marketing', $q$with x as (delete from public.athlete_events returning 1) select count(*) from x$q$, '0');

-- Calls: only Admins and Marketing users see and change them and who's on them, find contacts with the contact
-- directory, and add new people (as contacts linked to a club or factory). Call 1 has the test athlete on it.
insert into public.calls (id, title, scheduled_at) values ('0000ace5-0000-4000-8000-0000000c0001', 'Access test call', now() + interval '1 day');
insert into public.call_contacts (call_id, contact_id) values ('0000ace5-0000-4000-8000-0000000c0001', '0000ace5-0000-4000-8000-0000000b0013');
-- The signed-in user adds a new person to call 1, linked to the test organization: 1 when they're a contact, on the
-- call and linked (not as the default contact, which the organization already has).
create function pg_temp.is_plain_org_link(c uuid) returns bigint language sql security definer as $f$
  select count(*) from public.organization_contacts where contact_id = c and organization_id = '0000ace5-0000-4000-8000-0000000b0001' and not is_default;
$f$;
create function pg_temp.add_new_call_person() returns int language plpgsql as $f$
declare
  c uuid;
begin
  c := public.add_call_contact('0000ace5-0000-4000-8000-0000000c0001', '{"first_name":"New","last_name":"Caller","email":"New@Access-Test.invalid"}',
                               'organization', '0000ace5-0000-4000-8000-0000000b0001');
  return (select count(*) from public.call_contacts where call_id = '0000ace5-0000-4000-8000-0000000c0001' and contact_id = c)
       * pg_temp.is_plain_org_link(c)
       * (select count(*) from public.contact_directory() d where d.id = c and d.email = 'new@access-test.invalid');
end $f$;
create function pg_temp.calls_seen_when_marketing_disabled() returns int language plpgsql as $f$
begin
  perform pg_temp.disable_marketing();
  return (select count(*) from public.calls);
end $f$;
do $$
declare
  who text;
begin
  foreach who in array array['admin', 'marketing'] loop
    perform pg_temp.check('calls: admins and marketing see them', who, $q$select count(*) from public.calls where id = '0000ace5-0000-4000-8000-0000000c0001'$q$, '1');
    perform pg_temp.check('calls: admins and marketing add one', who,
      $q$with x as (insert into public.calls (title, scheduled_at) values ('New call', now()) returning 1) select count(*) from x$q$, '1');
    perform pg_temp.check('calls: admins and marketing change one', who,
      $q$with x as (update public.calls set status = 'done', transcript = 'Hello' where id = '0000ace5-0000-4000-8000-0000000c0001' returning 1) select count(*) from x$q$, '1');
    perform pg_temp.check('calls: admins and marketing delete one', who,
      $q$with x as (delete from public.calls where id = '0000ace5-0000-4000-8000-0000000c0001' returning 1) select count(*) from x$q$, '1');
    perform pg_temp.check('call_contacts: admins and marketing see who''s on a call', who,
      $q$select count(*) from public.call_contacts where call_id = '0000ace5-0000-4000-8000-0000000c0001'$q$, '1');
    perform pg_temp.check('call_contacts: admins and marketing put a club contact on a call', who,
      $q$with x as (insert into public.call_contacts (call_id, contact_id) values ('0000ace5-0000-4000-8000-0000000c0001', '0000ace5-0000-4000-8000-0000000b0002') returning 1) select count(*) from x$q$, '1');
    perform pg_temp.check('call_contacts: admins and marketing take someone off', who,
      $q$with x as (delete from public.call_contacts where call_id = '0000ace5-0000-4000-8000-0000000c0001' returning 1) select count(*) from x$q$, '1');
    perform pg_temp.check('contacts: admins and marketing find any contact in the directory', who,
      $q$select count(*) from public.contact_directory() where id in ('0000ace5-0000-4000-8000-0000000b0002', '0000ace5-0000-4000-8000-0000000f0011', '0000ace5-0000-4000-8000-0000000b0013')$q$, '3');
    perform pg_temp.check('contacts: the directory says what each is linked to', who,
      $q$select count(*) from public.contact_directory() where id = '0000ace5-0000-4000-8000-0000000b0013' and linked = '{Athlete}'$q$, '1');
    perform pg_temp.check('calls: admins and marketing list clubs and factories to link to', who,
      $q$select count(*) from public.call_link_owners() where id in ('0000ace5-0000-4000-8000-0000000b0001', '0000ace5-0000-4000-8000-0000000f0001')$q$, '2');
    perform pg_temp.check('calls: admins and marketing add someone new, linked to a club', who, 'select pg_temp.add_new_call_person()', '1');
  end loop;
  foreach who in array array['anon', 'club', 'factory_b', 'dealer', 'athlete', 'designer'] loop
    -- Visitors who aren't signed in are refused the tables outright.
    perform pg_temp.check('calls: others see none', who, 'select count(*) from public.calls', case when who = 'anon' then 'denied' else '0' end);
    perform pg_temp.check('calls: others can''t add one', who, $q$insert into public.calls (title, scheduled_at) values ('x', now())$q$, 'denied');
    perform pg_temp.check('calls: others can''t change one', who, $q$with x as (update public.calls set title = 'x' returning 1) select count(*) from x$q$, case when who = 'anon' then 'denied' else '0' end);
    perform pg_temp.check('calls: others can''t delete one', who, $q$with x as (delete from public.calls returning 1) select count(*) from x$q$, case when who = 'anon' then 'denied' else '0' end);
    perform pg_temp.check('call_contacts: others see none', who, 'select count(*) from public.call_contacts', case when who = 'anon' then 'denied' else '0' end);
    perform pg_temp.check('call_contacts: others can''t put anyone on a call', who,
      $q$insert into public.call_contacts (call_id, contact_id) values ('0000ace5-0000-4000-8000-0000000c0001', '0000ace5-0000-4000-8000-0000000b0002')$q$, 'denied');
    perform pg_temp.check('contacts: others can''t use the directory', who, 'select count(*) from public.contact_directory()', 'denied');
    perform pg_temp.check('calls: others can''t list clubs and factories', who, 'select count(*) from public.call_link_owners()', 'denied');
    perform pg_temp.check('calls: others can''t add people', who,
      $q$select public.add_call_contact('0000ace5-0000-4000-8000-0000000c0001', '{"first_name":"A","last_name":"B"}')$q$, 'denied');
  end loop;
end $$;
select pg_temp.check('contacts: marketing still can''t read club contacts directly', 'marketing',
  $q$select count(*) from public.contacts where id = '0000ace5-0000-4000-8000-0000000b0002'$q$, '0');
select pg_temp.check('contacts: marketing still can''t change contacts', 'marketing',
  $q$with x as (update public.contacts set first_name = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('calls: adding someone needs a name', 'marketing',
  $q$select public.add_call_contact('0000ace5-0000-4000-8000-0000000c0001', '{"first_name":" ","last_name":"B"}')$q$, 'error');
select pg_temp.check('calls: a call needs a title', 'admin', $q$insert into public.calls (title, scheduled_at) values (' ', now())$q$, 'error');
select pg_temp.check('calls: an unknown status is refused', 'admin',
  $q$update public.calls set status = 'maybe' where id = '0000ace5-0000-4000-8000-0000000c0001'$q$, 'error');
select pg_temp.check('calls: a disabled marketing user sees none', 'marketing', 'select pg_temp.calls_seen_when_marketing_disabled()', '0');
select pg_temp.check('calls: a new call records the marketing user who created it', 'marketing',
  $q$with x as (insert into public.calls (title, scheduled_at, created_by, created_by_name) values ('Mine', now(), '0000ace5-0000-4000-8000-000000000001', 'Someone else') returning created_by, created_by_name)
     select count(*) from x where created_by = '0000ace5-0000-4000-8000-00000000000a' and created_by_name = (select coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email) from public.profiles p where p.id = '0000ace5-0000-4000-8000-00000000000a')$q$, '1');
select pg_temp.check('calls: who created a call can''t be changed', 'admin',
  $q$with x as (update public.calls set created_by = '0000ace5-0000-4000-8000-00000000000a', created_by_name = 'Changed' where id = '0000ace5-0000-4000-8000-0000000c0001' returning created_by_name)
     select count(*) from x where created_by_name is distinct from 'Changed'$q$, '1');

-- Tasks for Marketing and Designer users: task 3 is for the marketing user, task 4 for the designer, each with a
-- note from the admin. Each sees and works on only their own, like a factory user.
insert into public.tasks (id, title, assignee_id) values
  ('0000ace5-0000-4000-8000-0000000a0003', 'Access test task for marketing', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000000a0004', 'Access test task for the designer', pg_temp.user_id('designer'));
insert into public.notes (task_id, body) values
  ('0000ace5-0000-4000-8000-0000000a0003', 'Access test marketing task note'),
  ('0000ace5-0000-4000-8000-0000000a0004', 'Access test designer task note');
select pg_temp.check('tasks: admin gives one to marketing', 'admin', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('marketing')), 'ok');
select pg_temp.check('tasks: admin gives one to a designer', 'admin', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('designer')), 'ok');
select pg_temp.check('tasks: admin can give one to a dealer', 'admin', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('dealer')), 'ok');
select pg_temp.check('tasks: admin can give one to an athlete', 'admin', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('athlete')), 'ok');
select pg_temp.check('tasks: marketing sees every task', 'marketing', $q$select count(*) from public.tasks where id::text like '0000ace5-%'$q$, '4');
select pg_temp.check('tasks: designer sees only their own', 'designer', $q$select count(*) from public.tasks where id::text like '0000ace5-%'$q$, '1');
select pg_temp.check('tasks: dealer still sees none', 'dealer', $q$select count(*) from public.tasks$q$, '0');
select pg_temp.check('tasks: marketing changes the status', 'marketing', $q$with x as (update public.tasks set status = 'done' where id = '0000ace5-0000-4000-8000-0000000a0003' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('tasks: designer changes the status', 'designer', $q$with x as (update public.tasks set status = 'in_progress' where id = '0000ace5-0000-4000-8000-0000000a0004' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('tasks: marketing can''t change the title', 'marketing', $q$update public.tasks set title = 'x' where id = '0000ace5-0000-4000-8000-0000000a0003'$q$, 'denied');
select pg_temp.check('tasks: designer can''t give it to someone else', 'designer', format($q$update public.tasks set assignee_id = %L where id = '0000ace5-0000-4000-8000-0000000a0004'$q$, pg_temp.user_id('marketing')), 'denied');
select pg_temp.check('tasks: marketing adds one outside a project', 'marketing', $q$insert into public.tasks (title) values ('x')$q$, 'ok');
select pg_temp.check('tasks: marketing can''t put one on an order', 'marketing', $q$insert into public.tasks (title, order_id) values ('x', '0000ace5-0000-4000-8000-0000000d0001')$q$, 'denied');
-- Create a task: Designer and Dealer users create tasks for themselves, admins and Marketing users, outside projects,
-- and edit the ones they created.
select pg_temp.check('tasks: a Designer creates one for themselves and edits it', 'designer', $q$do $d$ declare t uuid; begin
  insert into public.tasks (title, assignee_id) values ('x', auth.uid()) returning id into t;
  update public.tasks set title = 'y', due_date = '2030-01-01' where id = t;
  if (select title from public.tasks where id = t) <> 'y' then raise exception 'not edited'; end if;
end $d$$q$, 'ok');
select pg_temp.check('tasks: a Dealer gives one to an admin', 'dealer', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('admin')), 'ok');
select pg_temp.check('tasks: a Dealer gives one to Marketing', 'dealer', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('marketing')), 'ok');
select pg_temp.check('tasks: a Dealer can''t give one to a factory user', 'dealer', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('factory')), 'denied');
select pg_temp.check('tasks: a Designer can''t give one to an athlete', 'designer', format($q$insert into public.tasks (title, assignee_id) values ('x', %L)$q$, pg_temp.user_id('athlete')), 'denied');
select pg_temp.check('tasks: a Designer can''t put one in a project', 'designer', $q$insert into public.tasks (title, project_id) values ('x', '0000ace5-0000-4000-8000-0000000a3001')$q$, 'denied');
select pg_temp.check('tasks: an athlete can''t create one', 'athlete', $q$insert into public.tasks (title) values ('x')$q$, 'denied');
select pg_temp.check('tasks: a club can''t create one', 'club', $q$insert into public.tasks (title) values ('x')$q$, 'denied');
select pg_temp.check('tasks: a Dealer sees the one they gave the admin, not the admin''s others', 'dealer', format($q$with x as (insert into public.tasks (title, assignee_id) values ('mine', %L) returning id) select count(*) from public.tasks t where t.created_by is distinct from auth.uid() and t.assignee_id is distinct from auth.uid()$q$, pg_temp.user_id('admin')), '0');
select pg_temp.check('tasks: designer can''t delete', 'designer', $q$with x as (delete from public.tasks returning 1) select count(*) from x$q$, '0');
select pg_temp.check('tasks: designer can''t change marketing''s', 'designer', $q$with x as (update public.tasks set status = 'done' where id = '0000ace5-0000-4000-8000-0000000a0003' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('tasks: emails the marketing user it''s for', 'admin', format($q$select count(*) from public.email_outbox where task_id = '0000ace5-0000-4000-8000-0000000a0003' and kind = 'task_assigned' and recipient_id = %L$q$, pg_temp.user_id('marketing')), '1');
select pg_temp.check('notes: marketing sees their task''s notes', 'marketing', $q$select count(*) from public.notes where task_id = '0000ace5-0000-4000-8000-0000000a0003'$q$, '1');
select pg_temp.check('notes: marketing reads every task''s notes', 'marketing', $q$select count(*) from public.notes where task_id is not null and task_id <> '0000ace5-0000-4000-8000-0000000a0003'$q$, '2');
select pg_temp.check('notes: designer adds a note to their task', 'designer', $q$insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a0004', 'x')$q$, 'ok');
select pg_temp.check('notes: designer can''t add to marketing''s task', 'designer', $q$insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a0003', 'x')$q$, 'denied');
select pg_temp.check('notes: designer sees only their own task''s notes', 'designer', $q$select count(*) from public.notes where task_id is not null$q$, '1');
select pg_temp.check('notes: designer can''t delete the admin''s note on their task', 'designer', $q$with x as (delete from public.notes where task_id = '0000ace5-0000-4000-8000-0000000a0004' returning 1) select count(*) from x$q$, '0');

-- Pictures in formatted text: picture 1 is on the factory's task 1, 2 on call 1, 3 on the admin's task 2. Whoever
-- sees the task or call sees its pictures; adding one takes editing that text (admins for tasks, Admins and
-- Marketing users for calls). Removing one queues it for deletion from R2.
-- Picture 1 was just added, 2 two hours ago, 3 two days ago; none is in its text yet.
insert into public.files (id, task_id, call_id, name, content_type, size_bytes, created_at) values
  ('0000ace5-0000-4000-8000-0000000f0001', '0000ace5-0000-4000-8000-0000000a0001', null, 'a.png', 'image/png', 10, now()),
  ('0000ace5-0000-4000-8000-0000000f0002', null, '0000ace5-0000-4000-8000-0000000c0001', 'b.jpg', 'image/jpeg', 10, now() - interval '2 hours'),
  ('0000ace5-0000-4000-8000-0000000f0003', '0000ace5-0000-4000-8000-0000000a0002', null, 'c.png', 'image/png', 10, now() - interval '2 days');
create function pg_temp.queued_for_removal(f uuid) returns bigint language sql security definer as $f$
  select count(*) from private.removed_files where id = f;
$f$;
create function pg_temp.remove_picture_1() returns bigint language plpgsql as $f$
begin
  delete from public.files where id = '0000ace5-0000-4000-8000-0000000f0001';
  return pg_temp.queued_for_removal('0000ace5-0000-4000-8000-0000000f0001');
end $f$;
-- Saves call 1's transcript, with or without picture 2, then counts picture 2.
create function pg_temp.save_transcript(with_picture boolean) returns bigint language plpgsql as $f$
begin
  update public.calls set transcript = case when with_picture then '<p>Hi</p><img data-file="0000ace5-0000-4000-8000-0000000f0002">' else '<p>Hi</p>' end
  where id = '0000ace5-0000-4000-8000-0000000c0001';
  return (select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000f0002');
end $f$;
-- Saves task 1's description without picture 1 (added just now), then counts picture 1.
create function pg_temp.save_task_1_description() returns bigint language plpgsql as $f$
begin
  update public.tasks set description = '<p>No picture</p>' where id = '0000ace5-0000-4000-8000-0000000a0001';
  return (select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000f0001');
end $f$;
-- The admin adds a picture to task 1 just now, then saves the description without it: how many of their own picture
-- and of picture 1 (someone else's, also new) are left, as digits.
create function pg_temp.save_without_own_new_picture() returns text language plpgsql as $f$
declare
  mine uuid;
begin
  insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0001', 'mine.png', 'image/png', 10)
  returning id into mine;
  update public.tasks set description = '<p>Changed my mind</p>' where id = '0000ace5-0000-4000-8000-0000000a0001';
  return (select count(*) from public.files where id = mine)::text
    || (select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000f0001')::text;
end $f$;
-- The daily cleanup, as the scheduled job runs it, as digits: how many pictures went, how many of 1 and 2 (too
-- recent) stayed, and whether 3 was queued for deletion from R2.
create function pg_temp.daily_picture_cleanup() returns text language plpgsql security definer as $f$
declare
  gone integer;
begin
  -- At least the test's own picture goes; real ones on TEST waiting for tonight's cleanup may go too.
  gone := private.remove_abandoned_pictures();
  return (gone >= 1)::int::text
    || (select count(*) from public.files where id in ('0000ace5-0000-4000-8000-0000000f0001', '0000ace5-0000-4000-8000-0000000f0002'))::text
    || pg_temp.queued_for_removal('0000ace5-0000-4000-8000-0000000f0003')::text;
end $f$;
select pg_temp.check('files: admin sees every picture', 'admin', $q$select count(*) from public.files where id::text like '0000ace5-%'$q$, '3');
select pg_temp.check('files: factory sees only its task''s picture', 'factory', $q$select count(*) from public.files where id::text like '0000ace5-%'$q$, '1');
select pg_temp.check('files: other factory sees none', 'factory_b', $q$select count(*) from public.files where id::text like '0000ace5-%'$q$, '0');
select pg_temp.check('files: marketing sees the call''s and every task''s pictures', 'marketing', $q$select count(*) from public.files where id::text like '0000ace5-%'$q$, '3');
select pg_temp.check('files: designer sees none', 'designer', $q$select count(*) from public.files where id::text like '0000ace5-%'$q$, '0');
select pg_temp.check('files: club sees none', 'club', $q$select count(*) from public.files where id::text like '0000ace5-%'$q$, '0');
select pg_temp.check('files: anon sees none', 'anon', $q$select count(*) from public.files where id::text like '0000ace5-%'$q$, 'denied');
select pg_temp.check('files: admin adds a picture to a task', 'admin',
  $q$insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0001', 'x.png', 'image/png', 10)$q$, 'ok');
select pg_temp.check('files: marketing adds a picture to a call', 'marketing',
  $q$insert into public.files (call_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000c0001', 'x.png', 'image/png', 10)$q$, 'ok');
-- For the task's notes; a file that isn't a picture stays with admins.
select pg_temp.check('files: factory stores a picture for its task''s notes', 'factory',
  $q$insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0001', 'x.png', 'image/png', 10)$q$, 'ok');
select pg_temp.check('files: factory can''t add a document to its task', 'factory',
  $q$insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0001', 'x.pdf', 'application/pdf', 10)$q$, 'denied');
select pg_temp.check('files: marketing stores a picture for their task''s notes', 'marketing',
  $q$insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0003', 'x.png', 'image/png', 10)$q$, 'ok');
select pg_temp.check('files: club can''t add one to a call', 'club',
  $q$insert into public.files (call_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000c0001', 'x.png', 'image/png', 10)$q$, 'denied');
select pg_temp.check('files: admin can''t say someone else added it', 'admin',
  format($q$insert into public.files (task_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000a0001', 'x.png', 'image/png', 10, %L)$q$, pg_temp.user_id('factory')), 'denied');
select pg_temp.check('files: only pictures', 'admin',
  $q$insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0001', 'x.svg', 'image/svg+xml', 10)$q$, 'error');
-- Documents on tasks (task_files migration): the same people add, see and remove them as the task's pictures.
select pg_temp.check('files: admin adds a document to a task, in its folder', 'admin',
  $q$with x as (insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0001', 'sizes.pdf', 'application/pdf', 10) returning id, path) select count(*) from x where path = 'tasks/0000ace5-0000-4000-8000-0000000a0001/' || id || '.pdf'$q$, '1');
select pg_temp.check('files: ' || w || ' can''t add a document to a task', w,
  $q$insert into public.files (task_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000a0001', 'sizes.pdf', 'application/pdf', 10)$q$, 'denied') from unnest(array['factory', 'marketing', 'designer', 'club', 'dealer', 'anon']) w;
select pg_temp.check('files: a call takes no document', 'marketing',
  $q$insert into public.files (call_id, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000000c0001', 'sizes.pdf', 'application/pdf', 10)$q$, 'error');
create function pg_temp.document_on_task_1() returns uuid language sql security definer as $f$
  insert into public.files (task_id, name, content_type, size_bytes, created_at)
  values ('0000ace5-0000-4000-8000-0000000a0001', 'sizes.pdf', 'application/pdf', 10, now() - interval '2 days') returning id;
$f$;
create function pg_temp.sweep_pictures() returns void language sql security definer as $f$ select private.remove_abandoned_pictures(); $f$;
select pg_temp.check('files: a task''s document stays when its description is saved, and through the daily cleanup', 'admin', $q$do $d$ declare f uuid := pg_temp.document_on_task_1(); begin
  update public.tasks set description = '<p>Nothing here</p>' where id = '0000ace5-0000-4000-8000-0000000a0001';
  perform pg_temp.sweep_pictures();
  if not exists (select 1 from public.files where id = f) then raise exception 'gone'; end if; end $d$$q$, 'ok');
select pg_temp.check('files: ' || w || ' and a task''s document', w, $q$do $d$ declare f uuid := pg_temp.document_on_task_1(); begin
  if (select count(*) from public.files where id = f) <> $q$ || n || $q$ then raise exception 'wrong'; end if; end $d$$q$, 'ok')
from (values ('factory', 1), ('factory_b', 0), ('marketing', 1), ('designer', 0), ('club', 0)) v(w, n);
select pg_temp.check('files: factory can''t remove its task''s document', 'factory', $q$do $d$ declare f uuid := pg_temp.document_on_task_1(); begin
  delete from public.files where id = f; if found then raise exception 'removed'; end if; end $d$$q$, 'ok');
select pg_temp.check('files: nobody changes one', 'admin', $q$update public.files set name = 'x'$q$, 'denied');
select pg_temp.check('files: factory can''t remove its task''s picture', 'factory', $q$with x as (delete from public.files returning 1) select count(*) from x$q$, '0');
select pg_temp.check('files: admin removes one, and it''s queued for deletion from R2', 'admin', 'select pg_temp.remove_picture_1()', '1');
select pg_temp.check('files: saving a transcript without its picture removes the picture', 'marketing', 'select pg_temp.save_transcript(false)', '0');
select pg_temp.check('files: saving a transcript with its picture keeps it', 'marketing', 'select pg_temp.save_transcript(true)', '1');
select pg_temp.check('files: a picture added in the last hour waits for the daily cleanup', 'admin', 'select pg_temp.save_task_1_description()', '1');
select pg_temp.check('files: your own new picture goes as soon as you save without it; others'' wait', 'admin', 'select pg_temp.save_without_own_new_picture()', '01');
select pg_temp.check('files: the daily cleanup removes pictures a day old not in their text', 'admin', 'select pg_temp.daily_picture_cleanup()', '121');
select pg_temp.check('files: nobody runs the cleanup themselves', 'admin', 'select private.remove_abandoned_pictures()', 'denied');
select pg_temp.check('files: only the files function empties the queue', 'marketing', $q$select public.forget_removed_files(array['0000ace5-0000-4000-8000-0000000f0001']::uuid[])$q$, 'denied');

-- Needed by and the race. Admins set them on an order, and link it to an event, whose name and date it then takes and
-- keeps in step; factories see them but can't change them. Clubs give them on Submit an order, and turning the
-- request into an order copies them.
select pg_temp.check('orders: admin sets Needed by and a race', 'admin',
  $q$with x as (update public.orders set needed_by = '2027-04-01', race_name = 'Own race', race_date = '2027-04-10' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('orders: factory can''t change Needed by', 'factory',
  $q$update public.orders set needed_by = '2027-04-01' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('orders: factory can''t link an event', 'factory',
  $q$update public.orders set event_id = '0000ace5-0000-4000-8000-0000000e0001' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
-- The admin links order A to event 1, typing another race too, then moves the event: digits for the race name being
-- the event's, then the date following the event's new date.
create function pg_temp.link_event() returns text language plpgsql as $f$
declare
  linked int;
  moved int;
begin
  update public.orders set event_id = '0000ace5-0000-4000-8000-0000000e0001', race_name = 'Typed race', race_date = '2030-01-01'
  where id = '0000ace5-0000-4000-8000-0000000d0001';
  linked := (select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' and race_name = 'Access test race' and race_date = '2027-05-01');
  update public.events set event_date = '2027-05-08' where id = '0000ace5-0000-4000-8000-0000000e0001';
  moved := (select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' and race_date = '2027-05-08');
  return linked::text || moved::text;
end $f$;
select pg_temp.check('orders: a linked event gives the order its race, and moving it moves the race', 'admin', 'select pg_temp.link_event()', '11');
-- The admin deletes event 1 after linking order A to it: the order keeps the race.
create function pg_temp.delete_linked_event() returns bigint language plpgsql as $f$
begin
  update public.orders set event_id = '0000ace5-0000-4000-8000-0000000e0001' where id = '0000ace5-0000-4000-8000-0000000d0001';
  delete from public.events where id = '0000ace5-0000-4000-8000-0000000e0001';
  return (select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001' and event_id is null and race_name = 'Access test race');
end $f$;
select pg_temp.check('orders: deleting the event leaves the race on the order', 'admin', 'select pg_temp.delete_linked_event()', '1');
-- The admin changes order A's Needed by: 1 when the order's history has it.
create function pg_temp.needed_by_history() returns bigint language plpgsql as $f$
begin
  update public.orders set needed_by = '2027-03-15' where id = '0000ace5-0000-4000-8000-0000000d0001';
  return (select count(*) from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0001' and changes ? 'needed_by');
end $f$;
select pg_temp.check('order_events: Needed by is in the order''s history', 'admin', 'select pg_temp.needed_by_history()', '1');
select pg_temp.check('submit_order_request: a club gives Needed by and a race', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}]', '', '{}', (current_date + 30), (current_date + 40), 'Club race')$q$, 'ok');
select pg_temp.check('submit_order_request: refuses a Needed by in the past', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'access-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}]', '', '{}', (current_date - 1))$q$, 'error');
update public.order_requests set needed_by = '2027-04-01', race_name = 'Request race', race_date = '2027-04-10'
where id = '0000ace5-0000-4000-8000-0000000b0006';
-- The admin turns the test request, needed by 2027-04-01 for Request race on 2027-04-10, into an order: 1 when the
-- order has them.
create function pg_temp.convert_with_race() returns bigint language plpgsql as $f$
declare
  made uuid;
begin
  made := public.convert_order_request('0000ace5-0000-4000-8000-0000000b0006', 'ACCESS_TEST_RACE');
  return (select count(*) from public.orders where id = made and needed_by = '2027-04-01' and race_name = 'Request race' and race_date = '2027-04-10');
end $f$;
select pg_temp.check('convert_order_request: the order gets the request''s Needed by and race', 'admin', 'select pg_temp.convert_with_race()', '1');

-- OneDrive folders: only admins say where an order's files live, or its organization's.
select pg_temp.check('onedrive: admin sets the order''s folder', 'admin', $q$with x as (update public.orders set onedrive_path = 'USA/ACCESS TEST', onedrive_folder_id = 'ABC123' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('onedrive: factory can''t change the order''s folder', 'factory', $q$update public.orders set onedrive_path = 'USA/OTHER' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('onedrive: factory can''t change the order''s folder id', 'factory', $q$update public.orders set onedrive_folder_id = 'XYZ' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'denied');
select pg_temp.check('onedrive: club can''t change the order''s folder', 'club', $q$with x as (update public.orders set onedrive_path = 'USA/OTHER' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('onedrive: admin sets the organization''s folder', 'admin', $q$with x as (update public.organizations set onedrive_path = 'USA/ACCESS TEST' where id = '0000ace5-0000-4000-8000-0000000b0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('onedrive: club can''t change its organization''s folder', 'club', $q$with x as (update public.organizations set onedrive_path = 'USA/OTHER' returning 1) select count(*) from x$q$, 'denied');
-- Who added which order file: written by the onedrive function only, read by admins only (MARGEN Files' names can
-- say more than factories and clubs should see). A factory user adding to Factory Files emails each admin once.
insert into public.order_file_events (order_id, item_id, part, name, action, changed_by) values
  ('0000ace5-0000-4000-8000-0000000d0001', 'ACCESS-1', 'margen', 'Quote.pdf', 'added', pg_temp.user_id('admin')),
  ('0000ace5-0000-4000-8000-0000000d0001', 'ACCESS-2', 'document', 'Job sheet.pdf', 'added', pg_temp.user_id('factory')),
  ('0000ace5-0000-4000-8000-0000000d0001', 'ACCESS-3', 'factory', 'Job sheet 2.pdf', 'added', pg_temp.user_id('factory'));
select pg_temp.check('order_file_events: admin sees them', 'admin', $q$select count(*) from public.order_file_events where item_id like 'ACCESS-%'$q$, '3');
select pg_temp.check('order_file_events: factory sees none', 'factory', $q$select count(*) from public.order_file_events$q$, '0');
select pg_temp.check('order_file_events: club sees none', 'club', $q$select count(*) from public.order_file_events$q$, '0');
select pg_temp.check('order_file_events: anon sees none', 'anon', $q$select count(*) from public.order_file_events$q$, 'denied');
select pg_temp.check('order_file_events: nobody adds one', 'factory', $q$insert into public.order_file_events (order_id, item_id, part, name, action) values ('0000ace5-0000-4000-8000-0000000d0001', 'X', 'factory', 'x', 'added')$q$, 'denied');
select pg_temp.check('order_file_events: nobody changes one', 'admin', $q$update public.order_file_events set name = 'x'$q$, 'denied');
select pg_temp.check('order_file_events: the factory user is named', 'admin', $q$select count(*) from public.order_file_events where item_id = 'ACCESS-2' and changed_by_name = 'factory@access-test.invalid'$q$, '1');
select pg_temp.check('order_file_events: two job sheets, one email per admin', 'admin',
  $q$select ((select count(*) from public.email_outbox where kind = 'job_sheet_added' and order_id = '0000ace5-0000-4000-8000-0000000d0001' and status = 'pending')
          = (select count(*) from public.profiles where role = 'admin' and disabled_at is null and coalesce(btrim(email), '') <> ''
               and not automation and not ('job_sheet_added' = any (muted_email_kinds))))::int$q$, '1');
do $$ begin
  if private.job_sheet_email_details('0000ace5-0000-4000-8000-0000000d0001', pg_temp.user_id('admin')) ->> 'added' is distinct from 'pi' then
    raise exception 'The email doesn''t say which file was added.';
  end if;
end $$;
select pg_temp.check('onedrive: a folder outside CLIENTS is refused', 'admin', $q$update public.orders set onedrive_path = '../Finance' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');

-- History of leads, tasks and bug reports: one row when each test record was added (as the test's owner, so no
-- author), plus bug A moving to Waiting for reply (the admin's note asks the club) and bug C set to Fixed with its
-- closing note. Whoever sees the record sees its history; nobody writes to it.
select pg_temp.check('record_events: admin sees the test lead''s', 'admin', $q$select count(*) from public.record_events where lead_id = '0000ace5-0000-4000-8000-0000000b0004'$q$, '1');
select pg_temp.check('record_events: marketing sees no lead''s', 'marketing', $q$select count(*) from public.record_events where lead_id is not null$q$, '0');
select pg_temp.check('record_events: factory sees no lead''s', 'factory', $q$select count(*) from public.record_events where lead_id is not null$q$, '0');
select pg_temp.check('record_events: admin sees every test task''s', 'admin', $q$select count(*) from public.record_events where task_id::text like '0000ace5-%'$q$, '4');
select pg_temp.check('record_events: factory sees only its task''s', 'factory', $q$select count(*) from public.record_events where task_id is not null$q$, '1');
select pg_temp.check('record_events: other factory sees none', 'factory_b', $q$select count(*) from public.record_events$q$, '0');
select pg_temp.check('record_events: marketing sees every task''s history', 'marketing', $q$select count(*) from public.record_events where task_id is not null$q$, '4');
select pg_temp.check('record_events: admin sees every test bug report''s', 'admin', $q$select count(*) from public.record_events where bug_report_id::text like '0000ace5-%'$q$, '5');
select pg_temp.check('record_events: club sees only their own reports''', 'club', $q$select count(*) from public.record_events$q$, '4');
select pg_temp.check('record_events: club_b sees only their own report''s', 'club_b', $q$select count(*) from public.record_events$q$, '1');
select pg_temp.check('record_events: anon sees none', 'anon', $q$select count(*) from public.record_events$q$, 'denied');
select pg_temp.check('record_events: nobody adds one', 'admin', $q$insert into public.record_events (task_id, action) values ('0000ace5-0000-4000-8000-0000000a0002', 'updated')$q$, 'denied');
select pg_temp.check('record_events: nobody changes one', 'admin', $q$update public.record_events set changes = '{}'$q$, 'denied');
select pg_temp.check('record_events: nobody removes one', 'admin', $q$delete from public.record_events$q$, 'denied');
-- The factory user moves task 1 on: 1 when that's recorded with who did it, by name.
create function pg_temp.task_1_status_change() returns bigint language plpgsql as $f$
begin
  update public.tasks set status = 'in_progress' where id = '0000ace5-0000-4000-8000-0000000a0001';
  return (select count(*) from public.record_events where task_id = '0000ace5-0000-4000-8000-0000000a0001' and action = 'updated'
    and changes = '{"status": {"from": "todo", "to": "in_progress"}}' and changed_by = auth.uid() and changed_by_name = 'factory@access-test.invalid');
end $f$;
-- The admin gives task 2 a due date, gives it to the factory user and changes its description: 1 when that's one row
-- with the date, both people by name, and the description only marked as changed.
create function pg_temp.task_2_changes() returns bigint language plpgsql as $f$
begin
  update public.tasks set due_date = '2030-01-15', assignee_id = pg_temp.user_id('factory'), description = 'New words'
  where id = '0000ace5-0000-4000-8000-0000000a0002';
  return (select count(*) from public.record_events where task_id = '0000ace5-0000-4000-8000-0000000a0002' and action = 'updated'
    and changes = jsonb_build_object('due_date', jsonb_build_object('from', null, 'to', '2030-01-15'),
      'assignee', jsonb_build_object('from', 'admin@access-test.invalid', 'to', 'factory@access-test.invalid'), 'description', '{}'::jsonb));
end $f$;
-- The admin saves task 2 without changing anything the history keeps: still only the row from when it was added.
create function pg_temp.task_2_same() returns bigint language plpgsql as $f$
begin
  update public.tasks set title = title, updated_at = now() where id = '0000ace5-0000-4000-8000-0000000a0002';
  return (select count(*) from public.record_events where task_id = '0000ace5-0000-4000-8000-0000000a0002');
end $f$;
select pg_temp.check('record_events: a status change is recorded with who made it', 'factory', 'select pg_temp.task_1_status_change()', '1');
select pg_temp.check('record_events: due date, person and description changes are recorded', 'admin', 'select pg_temp.task_2_changes()', '1');
select pg_temp.check('record_events: a save that changes nothing kept isn''t', 'admin', 'select pg_temp.task_2_same()', '1');

-- Projects. Project 1 is owned by the marketing user and holds tasks for the factory, the designer and the admin,
-- both test orders and a note. Project 2 is the admin's, holds the marketing user's task, and marketing_b is its
-- Delegate Admin. Admins see all; Marketing manages the projects they own or are a Delegate Admin of; anyone else
-- with a task in a project sees its details and their own tasks only.
insert into auth.users (id, email, aud, role)
values (pg_temp.user_id('marketing_b'), 'marketing_b@access-test.invalid', 'authenticated', 'authenticated');
-- marketing_b is a Marketing Automation account: its checks also show that one has exactly a Marketing user's access.
update public.profiles set role = 'marketing', automation = true where id = pg_temp.user_id('marketing_b');
insert into public.projects (id, name, owner_id, created_by) values
  ('0000ace5-0000-4000-8000-0000000a3001', 'Access test project one', pg_temp.user_id('marketing'), pg_temp.user_id('admin')),
  ('0000ace5-0000-4000-8000-0000000a3002', 'Access test project two', pg_temp.user_id('admin'), pg_temp.user_id('admin'));
insert into public.project_delegates (project_id, user_id) values ('0000ace5-0000-4000-8000-0000000a3002', pg_temp.user_id('marketing_b'));
insert into public.tasks (id, title, assignee_id, project_id) values
  ('0000ace5-0000-4000-8000-0000000a3101', 'Access test project task for the factory', pg_temp.user_id('factory'), '0000ace5-0000-4000-8000-0000000a3001'),
  ('0000ace5-0000-4000-8000-0000000a3102', 'Access test project task for the designer', pg_temp.user_id('designer'), '0000ace5-0000-4000-8000-0000000a3001'),
  ('0000ace5-0000-4000-8000-0000000a3103', 'Access test project task for marketing', pg_temp.user_id('marketing'), '0000ace5-0000-4000-8000-0000000a3002'),
  ('0000ace5-0000-4000-8000-0000000a3104', 'Access test project task for the admin', pg_temp.user_id('admin'), '0000ace5-0000-4000-8000-0000000a3001');
insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3001', 'Access test project note');
create function pg_temp.outbox(k text, project uuid, who text) returns bigint language sql security definer as $f$
  select count(*) from public.email_outbox where kind = k and project_id = project and recipient_id = pg_temp.user_id(who);
$f$;
create function pg_temp.delete_project_1() returns bigint language plpgsql as $f$
begin
  delete from public.projects where id = '0000ace5-0000-4000-8000-0000000a3001';
  return (select count(*) from public.tasks where id in ('0000ace5-0000-4000-8000-0000000a3101', '0000ace5-0000-4000-8000-0000000a3102', '0000ace5-0000-4000-8000-0000000a3104') and project_id is null);
end $f$;
create function pg_temp.add_delegate_to_1() returns bigint language plpgsql as $f$
begin
  insert into public.project_delegates (project_id, user_id) values ('0000ace5-0000-4000-8000-0000000a3001', pg_temp.user_id('marketing_b'));
  return pg_temp.outbox('project_delegate', '0000ace5-0000-4000-8000-0000000a3001', 'marketing_b');
end $f$;
create function pg_temp.give_project_1_to_marketing_b() returns bigint language plpgsql as $f$
begin
  update public.projects set owner_id = pg_temp.user_id('marketing_b') where id = '0000ace5-0000-4000-8000-0000000a3001';
  return pg_temp.outbox('project_owner', '0000ace5-0000-4000-8000-0000000a3001', 'marketing_b');
end $f$;
create function pg_temp.note_on_project_1() returns bigint language plpgsql as $f$
begin
  insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3001', 'A new note');
  return (select count(*) from public.email_outbox o join public.notes n on n.id = o.note_id
          where o.kind = 'project_note_added' and n.body = 'A new note'
            and o.recipient_id in (pg_temp.user_id('marketing'), pg_temp.user_id('admin')));
end $f$;
create function pg_temp.project_1_due_soon() returns bigint language plpgsql security definer as $f$
begin
  update public.projects set due_date = current_date + 3 where id = '0000ace5-0000-4000-8000-0000000a3001';
  perform private.queue_project_due_soon_emails();
  return pg_temp.outbox('project_due_soon', '0000ace5-0000-4000-8000-0000000a3001', 'marketing');
end $f$;

select pg_temp.check('projects: admin sees all', 'admin', $q$select count(*) from public.projects where id::text like '0000ace5-%'$q$, '2');
select pg_temp.check('projects: marketing sees every project', 'marketing', $q$select count(*) from public.projects$q$, '3');
select pg_temp.check('projects: another Marketing user sees every project too', 'marketing_b', $q$select count(*) from public.projects$q$, '3');
select pg_temp.check('projects: designer sees only the one with their task', 'designer', $q$select count(*) from public.projects$q$, '1');
select pg_temp.check('projects: factory sees only the one with its task', 'factory', $q$select count(*) from public.projects$q$, '1');
select pg_temp.check('projects: other factory sees none', 'factory_b', $q$select count(*) from public.projects$q$, '0');
select pg_temp.check('projects: club sees none', 'club', $q$select count(*) from public.projects$q$, '0');
select pg_temp.check('projects: dealer sees none', 'dealer', $q$select count(*) from public.projects$q$, '0');
select pg_temp.check('projects: athlete sees none', 'athlete', $q$select count(*) from public.projects$q$, '0');
select pg_temp.check('projects: visitors see none', 'anon', $q$select count(*) from public.projects$q$, '0');
select pg_temp.check('projects: owner''s name is kept on it', 'designer', $q$select count(*) from public.projects where owner_name = 'marketing@access-test.invalid'$q$, '1');
select pg_temp.check('projects: marketing adds one, owned by them', 'marketing',
  $q$with x as (insert into public.projects (name, owner_id) values ('New project', auth.uid()) returning created_by) select count(*) from x where created_by = auth.uid()$q$, '1');
select pg_temp.check('projects: designer can''t add', 'designer', format($q$insert into public.projects (name, owner_id) values ('x', %L)$q$, pg_temp.user_id('marketing')), 'denied');
select pg_temp.check('projects: factory adds one, which is theirs and their factory''s', 'factory', format($q$with x as (insert into public.projects (name, owner_id) values ('x', %L) returning owner_id, factory_id) select count(*) from x where owner_id = auth.uid() and factory_id = '0000ace5-0000-4000-8000-0000000f0001'$q$, pg_temp.user_id('marketing')), '1');
select pg_temp.check('projects: the owner can''t be a designer', 'admin', format($q$insert into public.projects (name, owner_id) values ('x', %L)$q$, pg_temp.user_id('designer')), 'error');
select pg_temp.check('projects: no two with the same name', 'admin', $q$insert into public.projects (name, owner_id) values (' access TEST project one ', auth.uid())$q$, 'error');
select pg_temp.check('projects: owner renames theirs', 'marketing', $q$with x as (update public.projects set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000a3001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('projects: a task doesn''t let marketing change the project', 'marketing', $q$with x as (update public.projects set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000a3002' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('projects: a Delegate Admin changes it', 'marketing_b', $q$with x as (update public.projects set status = 'done' where id = '0000ace5-0000-4000-8000-0000000a3002' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('projects: designer can''t change it', 'designer', $q$with x as (update public.projects set name = 'x' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('projects: only admins change the owner', 'marketing', format($q$update public.projects set owner_id = %L where id = '0000ace5-0000-4000-8000-0000000a3001'$q$, pg_temp.user_id('marketing_b')), 'denied');
select pg_temp.check('projects: admin changes the owner, who is emailed', 'admin', 'select pg_temp.give_project_1_to_marketing_b()', '1');
select pg_temp.check('projects: owner can''t delete it', 'marketing', $q$with x as (delete from public.projects returning 1) select count(*) from x$q$, '0');
select pg_temp.check('projects: deleting one keeps its tasks', 'admin', 'select pg_temp.delete_project_1()', '3');
select pg_temp.check('projects: due soon emails the owner', 'admin', 'select pg_temp.project_1_due_soon()', '1');

select pg_temp.check('project_delegates: owner adds one, who is emailed', 'marketing', 'select pg_temp.add_delegate_to_1()', '1');
select pg_temp.check('project_delegates: a Delegate Admin can''t add others', 'marketing_b', format($q$insert into public.project_delegates (project_id, user_id) values ('0000ace5-0000-4000-8000-0000000a3002', %L)$q$, pg_temp.user_id('marketing')), 'denied');
select pg_temp.check('project_delegates: only Marketing users', 'marketing', format($q$insert into public.project_delegates (project_id, user_id) values ('0000ace5-0000-4000-8000-0000000a3001', %L)$q$, pg_temp.user_id('designer')), 'error');
select pg_temp.check('project_delegates: a Delegate Admin sees them', 'marketing_b', $q$select count(*) from public.project_delegates$q$, '1');
select pg_temp.check('project_delegates: marketing reads every project''s Delegate Admins', 'marketing', $q$select count(*) from public.project_delegates where project_id = '0000ace5-0000-4000-8000-0000000a3002'$q$, '1');
select pg_temp.check('project_delegates: designer sees none', 'designer', $q$select count(*) from public.project_delegates$q$, '0');
select pg_temp.check('project_delegates: admin removes one', 'admin', $q$with x as (delete from public.project_delegates where project_id = '0000ace5-0000-4000-8000-0000000a3002' returning 1) select count(*) from x$q$, '1');

select pg_temp.check('tasks: project owner sees its tasks and their own', 'marketing', $q$select count(*) from public.tasks where id::text like '0000ace5-0000-4000-8000-0000000a31%'$q$, '4');
select pg_temp.check('tasks: a Delegate Admin sees every task', 'marketing_b', $q$select count(*) from public.tasks where id::text like '0000ace5-0000-4000-8000-0000000a31%'$q$, '4');
select pg_temp.check('tasks: designer sees only theirs in a project', 'designer', $q$select count(*) from public.tasks where id::text like '0000ace5-0000-4000-8000-0000000a31%'$q$, '1');
select pg_temp.check('tasks: factory sees only its own in a project', 'factory', $q$select count(*) from public.tasks where id::text like '0000ace5-0000-4000-8000-0000000a31%'$q$, '1');
select pg_temp.check('tasks: project owner adds one for a designer', 'marketing', format($q$insert into public.tasks (title, assignee_id, project_id) values ('x', %L, '0000ace5-0000-4000-8000-0000000a3001')$q$, pg_temp.user_id('designer')), 'ok');
select pg_temp.check('tasks: not in a project they don''t manage', 'marketing', $q$insert into public.tasks (title, project_id) values ('x', '0000ace5-0000-4000-8000-0000000a3002')$q$, 'denied');
select pg_temp.check('tasks: project owner changes one', 'marketing', $q$with x as (update public.tasks set title = 'x', due_date = current_date where id = '0000ace5-0000-4000-8000-0000000a3101' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('tasks: project owner deletes one', 'marketing', $q$with x as (delete from public.tasks where id = '0000ace5-0000-4000-8000-0000000a3101' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('tasks: can''t move one to a project they don''t manage', 'marketing', $q$update public.tasks set project_id = '0000ace5-0000-4000-8000-0000000a3002' where id = '0000ace5-0000-4000-8000-0000000a3101'$q$, 'denied');
select pg_temp.check('tasks: Delegate Admin can''t change another project''s', 'marketing_b', $q$with x as (update public.tasks set title = 'x' where id = '0000ace5-0000-4000-8000-0000000a3101' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('tasks: designer still only changes the status in a project', 'designer', $q$update public.tasks set title = 'x' where id = '0000ace5-0000-4000-8000-0000000a3102'$q$, 'denied');
select pg_temp.check('tasks: designer changes the status of theirs in a project', 'designer', $q$with x as (update public.tasks set status = 'in_progress' where id = '0000ace5-0000-4000-8000-0000000a3102' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('tasks: designer can''t move their own into a project', 'designer', $q$update public.tasks set project_id = '0000ace5-0000-4000-8000-0000000a3001' where id = '0000ace5-0000-4000-8000-0000000a0004'$q$, 'denied');
select pg_temp.check('tasks: the assignee''s name is kept on it', 'marketing', $q$select count(*) from public.tasks where id = '0000ace5-0000-4000-8000-0000000a3101' and assignee_name = 'factory@access-test.invalid'$q$, '1');

select pg_temp.check('orders: project owner sees none', 'marketing', $q$select count(*) from public.orders$q$, '0');
select pg_temp.check('orders: aren''t in projects any more', 'admin', $q$select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders' and column_name = 'project_id'$q$, '0');

select pg_temp.check('calls: project owner puts one in their project', 'marketing', $q$with x as (update public.calls set project_id = '0000ace5-0000-4000-8000-0000000a3001' where id = '0000ace5-0000-4000-8000-0000000c0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('calls: not into a project they don''t manage', 'marketing_b', $q$update public.calls set project_id = '0000ace5-0000-4000-8000-0000000a3001' where id = '0000ace5-0000-4000-8000-0000000c0001'$q$, 'denied');
select pg_temp.check('calls: designer still sees none', 'designer', $q$select count(*) from public.calls$q$, '0');

select pg_temp.check('notes: project owner reads its notes', 'marketing', $q$select count(*) from public.notes where project_id = '0000ace5-0000-4000-8000-0000000a3001'$q$, '1');
select pg_temp.check('notes: marketing reads every project''s notes', 'marketing_b', $q$select count(*) from public.notes where project_id::text like '0000ace5-%'$q$, '1');
select pg_temp.check('notes: designer doesn''t see project notes', 'designer', $q$select count(*) from public.notes where project_id is not null$q$, '0');
select pg_temp.check('notes: factory doesn''t see project notes', 'factory', $q$select count(*) from public.notes where project_id is not null$q$, '0');
select pg_temp.check('notes: project owner adds one', 'marketing', $q$insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3001', 'x')$q$, 'ok');
select pg_temp.check('notes: designer can''t add to the project', 'designer', $q$insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3001', 'x')$q$, 'denied');
select pg_temp.check('notes: marketing adds notes to any project', 'marketing_b', $q$insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3001', 'x')$q$, 'ok');
select pg_temp.check('notes: designer sees their project task''s notes', 'designer', $q$select count(*) from public.notes where task_id = '0000ace5-0000-4000-8000-0000000a3102'$q$, '0');
select pg_temp.check('notes: a project note emails its owner, not the writer', 'admin', 'select pg_temp.note_on_project_1()', '1');

select pg_temp.check('record_events: project owner sees its tasks joining', 'marketing', $q$select count(*) from public.record_events where project_id = '0000ace5-0000-4000-8000-0000000a3001' and changes ? 'task'$q$, '3');
select pg_temp.check('record_events: designer sees none of the project''s', 'designer', $q$select count(*) from public.record_events where project_id is not null$q$, '0');
select pg_temp.check('record_events: factory sees none of the project''s', 'factory', $q$select count(*) from public.record_events where project_id is not null$q$, '0');
select pg_temp.check('record_events: marketing reads every project''s history', 'marketing_b', $q$select count(*) from public.record_events where project_id = '0000ace5-0000-4000-8000-0000000a3001'$q$, '4');
-- Seeing every project doesn't let Marketing change one they don't manage, or its tasks.
select pg_temp.check('projects: marketing can''t change one they don''t manage', 'marketing_b', $q$with x as (update public.projects set name = 'Renamed' where id = '0000ace5-0000-4000-8000-0000000a3001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('projects: marketing can''t delete one they don''t own', 'marketing_b', $q$with x as (delete from public.projects where id = '0000ace5-0000-4000-8000-0000000a3001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('tasks: marketing can''t add a task to a project they don''t manage', 'marketing_b', $q$insert into public.tasks (title, project_id) values ('x', '0000ace5-0000-4000-8000-0000000a3001')$q$, 'denied');
select pg_temp.check('tasks: marketing can''t change a task in a project they don''t manage', 'marketing_b', $q$with x as (update public.tasks set title = 'x' where project_id = '0000ace5-0000-4000-8000-0000000a3001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('tasks: marketing can''t delete a task in a project they don''t manage', 'marketing_b', $q$with x as (delete from public.tasks where project_id = '0000ace5-0000-4000-8000-0000000a3001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('project_delegates: marketing can''t add Delegate Admins to another''s project', 'marketing_b', format($q$insert into public.project_delegates (project_id, user_id) values ('0000ace5-0000-4000-8000-0000000a3001', %L)$q$, pg_temp.user_id('marketing_b')), 'denied');
select pg_temp.check('orders: seeing every project still shows marketing no orders', 'marketing_b', $q$select count(*) from public.orders$q$, '0');

select pg_temp.check('project_people: marketing gets the people', 'marketing', format($q$select count(*) from public.project_people() where id in (%L, %L, %L, %L)$q$,
  pg_temp.user_id('admin'), pg_temp.user_id('marketing'), pg_temp.user_id('designer'), pg_temp.user_id('factory_b')), '4');
select pg_temp.check('project_people: not clubs', 'admin', format($q$select count(*) from public.project_people() where id = %L$q$, pg_temp.user_id('club')), '0');
select pg_temp.check('project_people: athletes, to give them tasks', 'admin', format($q$select count(*) from public.project_people() where id = %L$q$, pg_temp.user_id('athlete')), '1');
select pg_temp.check('project_people: a designer gets themselves, admins and Marketing only', 'designer', format($q$select count(*) from public.project_people() where role not in ('admin', 'marketing') and id <> %L$q$, pg_temp.user_id('designer')), '0');
select pg_temp.check('project_people: visitors can''t', 'anon', $q$select count(*) from public.project_people()$q$, 'denied');

-- Labels: one shared list everyone signed in reads; admins and Marketing make them, only admins change or delete
-- them; whoever manages a project labels it and its tasks. One label, on project one and the factory's task in it.
insert into public.labels (id, name, color, created_by) values ('0000ace5-0000-4000-8000-0000000a4001', 'Access test label', 'blue', pg_temp.user_id('admin'));
insert into public.project_labels (project_id, label_id) values ('0000ace5-0000-4000-8000-0000000a3001', '0000ace5-0000-4000-8000-0000000a4001');
insert into public.task_labels (task_id, label_id) values ('0000ace5-0000-4000-8000-0000000a3101', '0000ace5-0000-4000-8000-0000000a4001');
-- Deletes the label as the user, then counts what's left of it: the label and its links to projects and tasks.
create function pg_temp.delete_label() returns bigint language plpgsql as $f$
begin
  delete from public.labels where id = '0000ace5-0000-4000-8000-0000000a4001';
  return (select count(*) from public.labels where id = '0000ace5-0000-4000-8000-0000000a4001') + (select count(*) from public.project_labels where label_id = '0000ace5-0000-4000-8000-0000000a4001') + (select count(*) from public.task_labels where label_id = '0000ace5-0000-4000-8000-0000000a4001');
end $f$;
select pg_temp.check('labels: a club user reads them', 'club', $q$select count(*) from public.labels where id = '0000ace5-0000-4000-8000-0000000a4001'$q$, '1');
select pg_temp.check('labels: visitors can''t', 'anon', $q$select count(*) from public.labels$q$, 'denied');
select pg_temp.check('labels: Marketing makes one', 'marketing', $q$insert into public.labels (name, color) values ('Access test new', 'red')$q$, 'ok');
select pg_temp.check('labels: a designer can''t make one', 'designer', $q$insert into public.labels (name, color) values ('x', 'red')$q$, 'denied');
select pg_temp.check('labels: a factory user makes one', 'factory', $q$insert into public.labels (name, color) values ('Access test factory label', 'red')$q$, 'ok');
select pg_temp.check('labels: the same name in another case is refused', 'admin', $q$insert into public.labels (name, color) values (' access TEST label ', 'red')$q$, 'error');
select pg_temp.check('labels: a colour that isn''t one of the set is refused', 'admin', $q$insert into public.labels (name, color) values ('x', '#ff0000')$q$, 'error');
select pg_temp.check('labels: Marketing can''t rename one', 'marketing', $q$with u as (update public.labels set name = 'x' where id = '0000ace5-0000-4000-8000-0000000a4001' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('labels: Marketing can''t delete one', 'marketing', $q$with d as (delete from public.labels where id = '0000ace5-0000-4000-8000-0000000a4001' returning 1) select count(*) from d$q$, '0');
select pg_temp.check('labels: admin renames one', 'admin', $q$with u as (update public.labels set name = 'Renamed', color = 'green' where id = '0000ace5-0000-4000-8000-0000000a4001' returning 1) select count(*) from u$q$, '1');
select pg_temp.check('labels: admin deletes one, and it comes off the project and task', 'admin', $q$select pg_temp.delete_label()$q$, '0');
select pg_temp.check('project_labels: someone with a task in the project sees its labels', 'factory', $q$select count(*) from public.project_labels where project_id = '0000ace5-0000-4000-8000-0000000a3001'$q$, '1');
select pg_temp.check('project_labels: a club user sees none', 'club', $q$select count(*) from public.project_labels$q$, '0');
select pg_temp.check('project_labels: the owner labels their project', 'marketing', $q$select public.set_labels('0000ace5-0000-4000-8000-0000000a3001', null, array['0000ace5-0000-4000-8000-0000000a4001']::uuid[])$q$, 'ok');
select pg_temp.check('project_labels: a Delegate Admin labels their project', 'marketing_b', $q$select public.set_labels('0000ace5-0000-4000-8000-0000000a3002', null, array['0000ace5-0000-4000-8000-0000000a4001']::uuid[])$q$, 'ok');
select pg_temp.check('project_labels: Marketing can''t label a project they don''t manage', 'marketing_b', $q$select public.set_labels('0000ace5-0000-4000-8000-0000000a3001', null, array['0000ace5-0000-4000-8000-0000000a4001']::uuid[])$q$, 'denied');
select pg_temp.check('project_labels: a factory user can''t label a project', 'factory', $q$insert into public.project_labels (project_id, label_id) values ('0000ace5-0000-4000-8000-0000000a3001', '0000ace5-0000-4000-8000-0000000a4001')$q$, 'denied');
select pg_temp.check('task_labels: the person with the task sees its labels', 'factory', $q$select count(*) from public.task_labels where task_id = '0000ace5-0000-4000-8000-0000000a3101'$q$, '1');
select pg_temp.check('task_labels: someone else in the project doesn''t', 'designer', $q$select count(*) from public.task_labels where task_id = '0000ace5-0000-4000-8000-0000000a3101'$q$, '0');
select pg_temp.check('task_labels: the person with the task can''t label it', 'factory', $q$select public.set_labels(null, '0000ace5-0000-4000-8000-0000000a3101', array[]::uuid[]) $q$, 'ok');
select pg_temp.check('task_labels: ...and its label stays', 'factory', $q$select count(*) from public.task_labels where task_id = '0000ace5-0000-4000-8000-0000000a3101'$q$, '1');
select pg_temp.check('task_labels: the project''s owner labels its tasks', 'marketing', $q$select public.set_labels(null, '0000ace5-0000-4000-8000-0000000a3102', array['0000ace5-0000-4000-8000-0000000a4001']::uuid[])$q$, 'ok');
select pg_temp.check('task_labels: a designer can''t label their task', 'designer', $q$select public.set_labels(null, '0000ace5-0000-4000-8000-0000000a3102', array['0000ace5-0000-4000-8000-0000000a4001']::uuid[])$q$, 'denied');
select pg_temp.check('set_labels: a project or a task, not both', 'admin', $q$select public.set_labels('0000ace5-0000-4000-8000-0000000a3001', '0000ace5-0000-4000-8000-0000000a3101', null)$q$, 'error');
select pg_temp.check('set_labels: visitors can''t', 'anon', $q$select public.set_labels('0000ace5-0000-4000-8000-0000000a3001', null, null)$q$, 'denied');

-- A factory's own project (project 3, factory A's): every user at the factory runs it, admins step in, Marketing
-- users only look, other factories and clubs don't see it. Its tasks go to the factory's users or to admins.
insert into public.projects (id, name, owner_id, factory_id) values ('0000ace5-0000-4000-8000-0000000a3003', 'Access test factory project', pg_temp.user_id('factory'), '0000ace5-0000-4000-8000-0000000f0001');
select pg_temp.check('factory projects: the factory sees its own', 'factory', $q$select count(*) from public.projects where id = '0000ace5-0000-4000-8000-0000000a3003'$q$, '1');
select pg_temp.check('factory projects: another factory doesn''t', 'factory_b', $q$select count(*) from public.projects where id = '0000ace5-0000-4000-8000-0000000a3003'$q$, '0');
select pg_temp.check('factory projects: a club doesn''t', 'club', $q$select count(*) from public.projects where id = '0000ace5-0000-4000-8000-0000000a3003'$q$, '0');
select pg_temp.check('factory projects: Marketing sees it', 'marketing', $q$select count(*) from public.projects where id = '0000ace5-0000-4000-8000-0000000a3003'$q$, '1');
select pg_temp.check('factory projects: Marketing can''t change it', 'marketing', $q$with u as (update public.projects set name = 'x' where id = '0000ace5-0000-4000-8000-0000000a3003' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('factory projects: the factory changes it', 'factory', $q$with u as (update public.projects set name = 'x', status = 'done' where id = '0000ace5-0000-4000-8000-0000000a3003' returning 1) select count(*) from u$q$, '1');
select pg_temp.check('factory projects: the factory can''t change its owner', 'factory', format($q$update public.projects set owner_id = %L where id = '0000ace5-0000-4000-8000-0000000a3003'$q$, pg_temp.user_id('admin')), 'denied');
select pg_temp.check('factory projects: the factory can''t move it to another factory', 'factory', $q$update public.projects set factory_id = '0000ace5-0000-4000-8000-0000000f0002' where id = '0000ace5-0000-4000-8000-0000000a3003'$q$, 'denied');
select pg_temp.check('factory projects: the factory can''t delete it', 'factory', $q$with d as (delete from public.projects where id = '0000ace5-0000-4000-8000-0000000a3003' returning 1) select count(*) from d$q$, '0');
select pg_temp.check('factory projects: another factory can''t change it', 'factory_b', $q$with u as (update public.projects set name = 'x' where id = '0000ace5-0000-4000-8000-0000000a3003' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('factory projects: the factory adds a task for itself', 'factory', $q$with x as (insert into public.tasks (title, project_id, assignee_id) values ('x', '0000ace5-0000-4000-8000-0000000a3003', auth.uid()) returning 1) select count(*) from x$q$, '1');
select pg_temp.check('factory projects: ...or for an admin', 'factory', format($q$insert into public.tasks (title, project_id, assignee_id) values ('x', '0000ace5-0000-4000-8000-0000000a3003', %L)$q$, pg_temp.user_id('admin')), 'ok');
select pg_temp.check('factory projects: ...but not for a Marketing user', 'factory', format($q$insert into public.tasks (title, project_id, assignee_id) values ('x', '0000ace5-0000-4000-8000-0000000a3003', %L)$q$, pg_temp.user_id('marketing')), 'error');
select pg_temp.check('factory projects: ...or another factory''s user', 'factory', format($q$insert into public.tasks (title, project_id, assignee_id) values ('x', '0000ace5-0000-4000-8000-0000000a3003', %L)$q$, pg_temp.user_id('factory_b')), 'error');
select pg_temp.check('factory projects: an admin can''t give its task to a Marketing user either', 'admin', format($q$insert into public.tasks (title, project_id, assignee_id) values ('x', '0000ace5-0000-4000-8000-0000000a3003', %L)$q$, pg_temp.user_id('marketing')), 'error');
select pg_temp.check('factory projects: a task can''t be about another factory''s order', 'factory', $q$insert into public.tasks (title, project_id, order_id) values ('x', '0000ace5-0000-4000-8000-0000000a3003', '0000ace5-0000-4000-8000-0000000d0002')$q$, 'denied');
select pg_temp.check('factory projects: the factory can''t add a task to someone else''s project', 'factory', $q$insert into public.tasks (title, project_id) values ('x', '0000ace5-0000-4000-8000-0000000a3001')$q$, 'denied');
select pg_temp.check('factory projects: the factory can''t add a task outside a project', 'factory', $q$insert into public.tasks (title) values ('x')$q$, 'denied');
select pg_temp.check('factory projects: another factory can''t add a task to it', 'factory_b', $q$insert into public.tasks (title, project_id) values ('x', '0000ace5-0000-4000-8000-0000000a3003')$q$, 'denied');
select pg_temp.check('factory projects: the factory adds a note to it', 'factory', $q$insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3003', 'x')$q$, 'ok');
select pg_temp.check('factory projects: the factory sees its history', 'factory', $q$select count(*) > 0 from public.record_events where project_id = '0000ace5-0000-4000-8000-0000000a3003'$q$, 'ok');
select pg_temp.check('factory projects: the factory labels it', 'factory', $q$select public.set_labels('0000ace5-0000-4000-8000-0000000a3003', null, array['0000ace5-0000-4000-8000-0000000a4001']::uuid[])$q$, 'ok');
select pg_temp.check('factory projects: the factory can''t add Delegate Admins', 'factory', format($q$insert into public.project_delegates (project_id, user_id) values ('0000ace5-0000-4000-8000-0000000a3003', %L)$q$, pg_temp.user_id('marketing')), 'denied');
select pg_temp.check('project_people: a factory user gets admins and their factory''s users', 'factory', $q$select count(*) from public.project_people() where not (role = 'admin' or (role = 'factory' and factory_id = '0000ace5-0000-4000-8000-0000000f0001'))$q$, '0');
select pg_temp.check('project_people: ...including themselves', 'factory', $q$select count(*) from public.project_people() where id = auth.uid()$q$, '1');
select pg_temp.check('project_people: a club gets nobody', 'club', $q$select count(*) from public.project_people()$q$, '0');

-- Where an organization's orders ship, and its address: admins and the organization's club users change them, club
-- users nothing else about it. The person orders ship to must be one of its people, with an address. A shipped
-- order's delivery details stay as they were (order A has shipped).
insert into public.organizations (id, name) values ('0000ace5-0000-4000-8000-0000000b0091', 'Access test other organization');
select pg_temp.check('organizations: a club user changes their organization''s address', 'club', $q$with u as (update public.organizations set recipient_name = 'Kai', recipient_phone = '1', address_line1 = '1 Beach', city = 'Kona', country = 'US' where id = '0000ace5-0000-4000-8000-0000000b0001' returning 1) select count(*) from u$q$, '1');
select pg_temp.check('organizations: a club user can''t rename their organization', 'club', $q$update public.organizations set name = 'x' where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, 'denied');
select pg_temp.check('organizations: a club user can''t change another organization', 'club', $q$with u as (update public.organizations set city = 'x' where id = '0000ace5-0000-4000-8000-0000000b0091' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('organizations: a factory user can''t change an organization', 'factory', $q$with u as (update public.organizations set city = 'x' where id = '0000ace5-0000-4000-8000-0000000b0001' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('organizations: orders can''t ship to someone not in the organization', 'admin', $q$update public.organizations set ship_to_contact_id = '0000ace5-0000-4000-8000-0000000b0013' where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, 'error');
select pg_temp.check('organizations: orders can''t ship to a person without an address', 'admin', $q$update public.organizations set ship_to_contact_id = '0000ace5-0000-4000-8000-0000000b0002' where id = '0000ace5-0000-4000-8000-0000000b0001'$q$, 'error');
select pg_temp.check('organizations: a club user ships their orders to one of their people', 'club', $q$do $d$ begin
  update public.contacts set address_line1 = '2 Reef', city = 'Kona', country = 'US' where id = '0000ace5-0000-4000-8000-0000000b0002';
  update public.organizations set ship_to_contact_id = '0000ace5-0000-4000-8000-0000000b0002' where id = '0000ace5-0000-4000-8000-0000000b0001';
  if not exists (select 1 from public.organizations where id = '0000ace5-0000-4000-8000-0000000b0001' and ship_to_contact_id = '0000ace5-0000-4000-8000-0000000b0002') then raise exception 'not set'; end if;
end $d$$q$, 'ok');
select pg_temp.check('organizations: removing that person ships the orders to the organization again', 'admin', $q$do $d$ begin
  update public.contacts set address_line1 = '2 Reef', city = 'Kona', country = 'US' where id = '0000ace5-0000-4000-8000-0000000b0002';
  update public.organizations set ship_to_contact_id = '0000ace5-0000-4000-8000-0000000b0002' where id = '0000ace5-0000-4000-8000-0000000b0001';
  delete from public.organization_contacts where organization_id = '0000ace5-0000-4000-8000-0000000b0001' and contact_id = '0000ace5-0000-4000-8000-0000000b0002';
  if exists (select 1 from public.organizations where id = '0000ace5-0000-4000-8000-0000000b0001' and ship_to_contact_id is not null) then raise exception 'still set'; end if;
end $d$$q$, 'ok');
select pg_temp.check('orders: a shipped order''s delivery details can''t change', 'admin', $q$update public.orders set delivery_city = 'Elsewhere' where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, 'error');
select pg_temp.check('orders: a shipped order''s other details still can', 'admin', $q$with u as (update public.orders set tracking_number = 'T-1' where id = '0000ace5-0000-4000-8000-0000000d0001' returning 1) select count(*) from u$q$, '1');

-- An order takes its organization's "Orders ship to" when it has no delivery details, and follows changes to it
-- while it's Received.
create function pg_temp.order_follows_club() returns int language plpgsql as $f$
declare made uuid; c1 text; c2 text;
begin
  update public.organizations set recipient_name = 'Kai', recipient_phone = '1', address_line1 = '1 Beach', city = 'Kona', country = 'US', ship_to_contact_id = null where id = '0000ace5-0000-4000-8000-0000000b0001';
  insert into public.orders (margen_order_id, organization_id) values ('ACCESS_TEST_FOLLOW', '0000ace5-0000-4000-8000-0000000b0001') returning id into made;
  select delivery_city into c1 from public.orders where id = made and delivery_from_organization;
  update public.organizations set city = 'Hilo' where id = '0000ace5-0000-4000-8000-0000000b0001';
  select delivery_city into c2 from public.orders where id = made;
  return case when c1 = 'Kona' and c2 = 'Hilo' then 1 else 0 end;
end $f$;
select pg_temp.check('orders: a new order takes its organization''s address, and follows it', 'admin', $q$select pg_temp.order_follows_club()$q$, '1');
create function pg_temp.club_moves_its_order() returns text language plpgsql security definer as $f$
declare made uuid;
begin
  update public.organizations set recipient_name = 'Kai', recipient_phone = '1', address_line1 = '1 Beach', city = 'Kona', country = 'US', ship_to_contact_id = null where id = '0000ace5-0000-4000-8000-0000000b0001';
  insert into public.orders (margen_order_id, organization_id) values ('ACCESS_TEST_FOLLOW_CLUB', '0000ace5-0000-4000-8000-0000000b0001') returning id into made;
  return made::text;
end $f$;
select pg_temp.check('orders: a club user''s new address reaches their Received order', 'club', $q$do $d$ declare made uuid := pg_temp.club_moves_its_order()::uuid; begin
  update public.organizations set city = 'Hilo' where id = '0000ace5-0000-4000-8000-0000000b0001';
  if (select delivery_city from public.orders where id = made) is distinct from 'Hilo' then raise exception 'not moved'; end if;
end $d$$q$, 'ok');
create function pg_temp.order_typed_stays() returns int language plpgsql as $f$
declare made uuid;
begin
  update public.organizations set recipient_name = 'Kai', recipient_phone = '1', address_line1 = '1 Beach', city = 'Kona', country = 'US', ship_to_contact_id = null where id = '0000ace5-0000-4000-8000-0000000b0001';
  insert into public.orders (margen_order_id, organization_id) values ('ACCESS_TEST_TYPED', '0000ace5-0000-4000-8000-0000000b0001') returning id into made;
  update public.orders set delivery_city = 'Lahaina', delivery_from_organization = false where id = made;
  update public.organizations set city = 'Hilo' where id = '0000ace5-0000-4000-8000-0000000b0001';
  return (select count(*) from public.orders where id = made and delivery_city = 'Lahaina');
end $f$;
select pg_temp.check('orders: an order given its own address keeps it', 'admin', $q$select pg_temp.order_typed_stays()$q$, '1');

-- View as: an admin's view as another user is read only, and ends. Session A is a club view still open, B one that
-- has ended.
insert into public.view_as_sessions (session_id, viewer_id, target_id, target_role, expires_at) values
  ('0000ace5-0000-4000-8000-0000000c7001', pg_temp.user_id('admin'), pg_temp.user_id('club'), 'club', now() + interval '30 minutes'),
  ('0000ace5-0000-4000-8000-0000000c7002', pg_temp.user_id('admin'), pg_temp.user_id('club'), 'club', now() - interval '1 minute');
-- Sets this check's sign-in to the club user's, from the given View as session.
create function pg_temp.in_view(sid uuid) returns void language sql as $f$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('club'), 'role', 'authenticated', 'session_id', sid)::text, true);
$f$;
select pg_temp.check('view as: the view sees what the club sees', 'club', $q$select count(*) from (select pg_temp.in_view('0000ace5-0000-4000-8000-0000000c7001')) x, public.profiles p where p.id = pg_temp.user_id('club')$q$, '1');
select pg_temp.check('view as: an athlete''s photo can''t be changed', 'athlete', $q$do $d$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', auth.uid(), 'role', 'authenticated', 'session_id', '0000ace5-0000-4000-8000-0000000c7001')::text, true);
  if public.can_change_athlete_photo('0000ace5-0000-4000-8000-0000000b0003') then raise exception 'allowed'; end if;
  perform public.remove_athlete_photo('0000ace5-0000-4000-8000-0000000b0003');
end $d$$q$, 'denied');
select pg_temp.check('view as: the view can''t change their organization', 'club', $q$do $d$ begin perform pg_temp.in_view('0000ace5-0000-4000-8000-0000000c7001'); update public.organizations set city = 'x' where id = '0000ace5-0000-4000-8000-0000000b0001'; end $d$$q$, 'denied');
select pg_temp.check('view as: the view can''t log an error either', 'club', $q$do $d$ begin perform pg_temp.in_view('0000ace5-0000-4000-8000-0000000c7001'); perform public.log_app_error('crash', 'x', null, null, null); end $d$$q$, 'denied');
select pg_temp.check('view as: the club user''s own sign-in still changes things', 'club', $q$with x as (update public.organizations set city = city where id = '0000ace5-0000-4000-8000-0000000b0001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('view as: an open view gets through', 'club', $q$do $d$ begin perform pg_temp.in_view('0000ace5-0000-4000-8000-0000000c7001'); perform public.check_view_as_request(); end $d$$q$, 'ok');
select pg_temp.check('view as: an ended view gets nothing more', 'club', $q$do $d$ begin perform pg_temp.in_view('0000ace5-0000-4000-8000-0000000c7002'); perform public.check_view_as_request(); end $d$$q$, 'denied');
select pg_temp.check('view as: ordinary sign-ins get through', 'club', $q$select public.check_view_as_request()$q$, 'ok');
select pg_temp.check('view as: signed-out visitors get through', 'anon', $q$select public.check_view_as_request()$q$, 'ok');
select pg_temp.check('view as: every table is read only during a view', 'admin',
  $q$select count(*) from pg_tables t where t.schemaname = 'public' and not exists (
       select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = t.tablename and g.tgname = 'read_only_while_viewing_as')$q$, '0');
select pg_temp.check('view as: admins read the log', 'admin', $q$select count(*) from public.view_as_sessions where session_id in ('0000ace5-0000-4000-8000-0000000c7001', '0000ace5-0000-4000-8000-0000000c7002')$q$, '2');
select pg_temp.check('view as: others can''t read the log', 'club', $q$select count(*) from public.view_as_sessions$q$, '0');
select pg_temp.check('view as: admins can''t write the log themselves', 'admin', $q$insert into public.view_as_sessions (session_id, expires_at) values (gen_random_uuid(), now())$q$, 'denied');
select pg_temp.check('view as: nobody signed in can put back a last sign-in', 'admin', $q$select public.keep_last_sign_in(pg_temp.user_id('club'), now())$q$, 'denied');

-- Order history keeps the name of whoever made a change, even after their account is deleted. The factory
-- user changes order A's tracking number, then their account is deleted (as the test's owner). Last, as no
-- later check uses the factory user.
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('factory'), 'role', 'authenticated')::text, true);
set local role authenticated;
update public.orders set tracking_number = 'NAME-TEST' where id = '0000ace5-0000-4000-8000-0000000d0001';
reset role;
select set_config('request.jwt.claims', '', true);
delete from auth.users where id = pg_temp.user_id('factory');
select pg_temp.check('order_events: history keeps a deleted user''s name', 'admin', $q$select count(*) from public.order_events where order_id = '0000ace5-0000-4000-8000-0000000d0001' and changed_by is null and changed_by_name = 'factory@access-test.invalid' and changes ? 'tracking_number'$q$, '1');

-- A club user belongs to the organization on their account and to every organization their contact belongs to. Here
-- the club user's contact joins a second organization: they then see its orders and change its address, and lose it
-- when the contact leaves. A club user with several organizations says which one a new contact is for.
insert into public.organizations (id, name) values ('0000ace5-0000-4000-8000-0000000b0092', 'Access test second organization');
insert into public.orders (id, margen_order_id, organization_id) values ('0000ace5-0000-4000-8000-0000000d0092', 'ACCESS_TEST_SECOND', '0000ace5-0000-4000-8000-0000000b0092');
insert into public.contacts (id, first_name, last_name, email) values ('0000ace5-0000-4000-8000-0000000b0093', 'Club', 'Person', 'club-person@access-test.invalid');
insert into public.organization_contacts (organization_id, contact_id) values ('0000ace5-0000-4000-8000-0000000b0001', '0000ace5-0000-4000-8000-0000000b0093');
update public.profiles set contact_id = '0000ace5-0000-4000-8000-0000000b0093' where id = pg_temp.user_id('club');
select pg_temp.check('several organizations: a club user doesn''t see another organization''s orders', 'club', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0092'$q$, '0');
select pg_temp.check('several organizations: add_my_contact needs no organization with one', 'club', $q$select (public.add_my_contact('One', 'Org') is not null)::int$q$, '1');
insert into public.organization_contacts (organization_id, contact_id) values ('0000ace5-0000-4000-8000-0000000b0092', '0000ace5-0000-4000-8000-0000000b0093');
select pg_temp.check('several organizations: a club user sees the orders of their contact''s organization', 'club', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0092'$q$, '1');
select pg_temp.check('several organizations: a club user still sees their own organization''s orders', 'club', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001'$q$, '1');
select pg_temp.check('several organizations: a club user reads both organizations', 'club', $q$select count(*) from public.organizations where id in ('0000ace5-0000-4000-8000-0000000b0001', '0000ace5-0000-4000-8000-0000000b0092')$q$, '2');
select pg_temp.check('several organizations: a club user reads the second organization''s contacts', 'club', $q$select count(*) from public.organization_contacts where organization_id = '0000ace5-0000-4000-8000-0000000b0092'$q$, '1');
select pg_temp.check('several organizations: a club user changes the second organization''s address', 'club', $q$with u as (update public.organizations set recipient_name = 'Kai', recipient_phone = '1', address_line1 = '1 Beach', city = 'Hilo', country = 'US' where id = '0000ace5-0000-4000-8000-0000000b0092' returning 1) select count(*) from u$q$, '1');
select pg_temp.check('several organizations: still not an organization they don''t belong to', 'club', $q$with u as (update public.organizations set city = 'x' where id = '0000ace5-0000-4000-8000-0000000b0091' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('several organizations: another club user doesn''t see it', 'club_b', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0092'$q$, '0');
select pg_temp.check('several organizations: factory users don''t see it', 'factory_b', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0092'$q$, '0');
select pg_temp.check('several organizations: add_my_contact asks which organization', 'club', $q$select public.add_my_contact('No', 'Org')$q$, 'error');
select pg_temp.check('several organizations: add_my_contact adds to the one chosen', 'club', $q$select (public.add_my_contact('Second', 'Org', null, '0000ace5-0000-4000-8000-0000000b0092') is not null)::int$q$, '1');
select pg_temp.check('several organizations: add_my_contact refuses an organization not theirs', 'club', $q$select public.add_my_contact('Other', 'Org', null, '0000ace5-0000-4000-8000-0000000b0091')$q$, 'denied');
update public.profiles set disabled_at = now() where id = pg_temp.user_id('club');
select pg_temp.check('several organizations: a disabled club user sees neither', 'club', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0092' or organization_id = '0000ace5-0000-4000-8000-0000000b0001'$q$, '0');
update public.profiles set disabled_at = null where id = pg_temp.user_id('club');
delete from public.organization_contacts where organization_id = '0000ace5-0000-4000-8000-0000000b0092' and contact_id = '0000ace5-0000-4000-8000-0000000b0093';
select pg_temp.check('several organizations: when the contact leaves, so does the access', 'club', $q$select count(*) from public.orders where id = '0000ace5-0000-4000-8000-0000000d0092'$q$, '0');

-- Who's online: anyone signed in notes that they're here; only admins read it, and nobody writes it directly.
select pg_temp.check('presence: a club user notes they''re here', 'club', $q$with x as (select public.note_presence()) select count(*) from x$q$, '1');
insert into public.user_presence (user_id) values (pg_temp.user_id('club_b'));
select pg_temp.check('presence: admins see when people were last seen', 'admin', $q$select count(*) from public.user_presence where user_id = pg_temp.user_id('club_b')$q$, '1');
select pg_temp.check('presence: others can''t read it', 'marketing', $q$select count(*) from public.user_presence$q$, '0');
select pg_temp.check('presence: a club user can''t read even their own', 'club', $q$select count(*) from public.user_presence$q$, '0');
select pg_temp.check('presence: nobody writes it directly', 'club', $q$insert into public.user_presence (user_id) values (pg_temp.user_id('club_b'))$q$, 'denied');
select pg_temp.check('presence: admins can''t change it either', 'admin', $q$update public.user_presence set last_seen_at = now() - interval '1 day'$q$, 'denied');

-- Messages for people: admins write them; each person reads only their own and marks it read with read_my_message.
select pg_temp.check('messages: admins write one, with their name on it', 'admin', $q$with i as (insert into public.user_messages (user_id, body) values (pg_temp.user_id('club_b'), 'Hello') returning created_by_name is not null as named) select count(*) from i where named$q$, '1');
insert into public.user_messages (user_id, body) values (pg_temp.user_id('club'), 'Hello club');
select pg_temp.check('messages: the club user reads their own', 'club', $q$select count(*) from public.user_messages where body = 'Hello club' and read_at is null$q$, '1');
select pg_temp.check('messages: another club user doesn''t see it', 'club_b', $q$select count(*) from public.user_messages$q$, '0');
select pg_temp.check('messages: factory users don''t see it', 'factory_b', $q$select count(*) from public.user_messages$q$, '0');
select pg_temp.check('messages: people can''t write their own', 'club', $q$insert into public.user_messages (user_id, body) values (pg_temp.user_id('club'), 'Mine')$q$, 'denied');
select pg_temp.check('messages: people can''t change theirs', 'club', $q$with u as (update public.user_messages set body = 'Changed' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('messages: people can''t delete theirs', 'club', $q$with d as (delete from public.user_messages returning 1) select count(*) from d$q$, '0');
select pg_temp.check('messages: Marketing can''t write them', 'marketing', $q$insert into public.user_messages (user_id, body) values (pg_temp.user_id('club_b'), 'Hi')$q$, 'denied');
select pg_temp.check('messages: Got it can be clicked', 'club', $q$with x as (select public.read_my_message()) select count(*) from x$q$, '1');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('club'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.read_my_message();
reset role;
select set_config('request.jwt.claims', '', true);
select pg_temp.check('messages: admins see it read', 'admin', $q$select count(*) from public.user_messages where user_id = pg_temp.user_id('club') and read_at is not null$q$, '1');
select pg_temp.check('messages: a new message shows again', 'admin', $q$with u as (update public.user_messages set body = 'Hello again' where user_id = pg_temp.user_id('club') returning read_at) select count(*) from u where read_at is null$q$, '1');
select pg_temp.check('messages: an empty message is refused', 'admin', $q$insert into public.user_messages (user_id, body) values (pg_temp.user_id('club_b'), '  ')$q$, 'error');

-- @ mentions in notes. The signed-in person writes a note about the test athlete and tags Marketing, a designer and
-- a club user: how many were tagged (Marketing only: designers don't read athlete notes, clubs can't be tagged).
create function pg_temp.tag_on_athlete_note() returns int language plpgsql as $f$
declare note uuid;
begin
  insert into public.notes (athlete_id, body) values ('0000ace5-0000-4000-8000-0000000b0003', 'Hi @Someone') returning id into note;
  return public.mention_in_note(note, array[pg_temp.user_id('marketing'), pg_temp.user_id('designer'), pg_temp.user_id('club')]);
end $f$;
select pg_temp.check('mentions: on an athlete note, only Marketing (not designers or clubs) can be tagged', 'admin', 'select pg_temp.tag_on_athlete_note()', '1');
-- The same, then how many mention emails wait for the Marketing user (a separate statement, so it sees them).
create function pg_temp.tag_and_count_emails() returns int language plpgsql as $f$
begin
  perform pg_temp.tag_on_athlete_note();
  return (select count(*) from public.email_outbox where kind = 'note_mention' and recipient_id = pg_temp.user_id('marketing'));
end $f$;
select pg_temp.check('mentions: tagging queues an email for the person tagged', 'admin', 'select pg_temp.tag_and_count_emails()', '1');
select pg_temp.check('mentions: the @ list on an order note offers admins only', 'admin',
  $q$select count(*) from public.mentionable_people('order_id', gen_random_uuid()) where role <> 'admin'$q$, '0');
select pg_temp.check('mentions: the @ list on a project note offers Marketing', 'admin',
  $q$select count(*) from public.mentionable_people('project_id', gen_random_uuid()) where id = pg_temp.user_id('marketing')$q$, '1');
select pg_temp.check('mentions: the @ list on an admins-only note offers admins only', 'admin',
  $q$select count(*) from public.mentionable_people('athlete_id', gen_random_uuid(), true) where role <> 'admin'$q$, '0');
select pg_temp.check('mentions: club users get no @ list', 'club',
  $q$select count(*) from public.mentionable_people('order_id', gen_random_uuid())$q$, '0');
select pg_temp.check('mentions: factory users get no @ list', 'factory',
  $q$select count(*) from public.mentionable_people('order_id', gen_random_uuid())$q$, '0');
select pg_temp.check('mentions: nobody tags people in a note they didn''t write', 'designer',
  $q$select public.mention_in_note(gen_random_uuid(), array[pg_temp.user_id('admin')])$q$, 'denied');
select pg_temp.check('mentions: nobody writes mentions directly', 'admin',
  $q$insert into public.note_mentions (note_id, user_id, mentioned_name) select id, pg_temp.user_id('marketing'), 'X' from public.notes limit 1$q$, 'denied');
select pg_temp.check('mentions: a club user sees no one''s mentions', 'club', 'select count(*) from public.note_mentions', '0');

-- The Contacts list's view and places follow the contacts' own access rules.
select pg_temp.check('contact list: a club user sees only the contacts they can read', 'club',
  $q$select ((select count(*) from public.contact_list) = (select count(*) from public.contacts))::int$q$, '1');
select pg_temp.check('contact list: Marketing sees only athletes'' contacts', 'marketing',
  $q$select count(*) from public.contact_list where not is_athlete$q$, '0');
select pg_temp.check('contact list: places count only the contacts a factory user can read', 'factory',
  $q$select (coalesce(sum(contacts), 0) = (select count(*) from public.contacts))::int from public.contact_places()$q$, '1');
select pg_temp.check('contact list: admins see every contact', 'admin',
  $q$select ((select count(*) from public.contact_list) = (select count(*) from public.contacts))::int$q$, '1');

-- Bug reports have no In progress status any more.
select pg_temp.check('bug_reports: In progress is no longer a status', 'admin', $q$update public.bug_reports set status = 'in_progress' where id = '0000ace5-0000-4000-8000-0000000b1001'$q$, 'error');

-- Item front images (item_images migration): everyone signed in sees them, only admins add and remove them, and every
-- file gets its folder path from the database.
select pg_temp.check('item images: admin adds one', 'admin', $q$with x as (insert into public.files (item_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000e0001', 'f.jpg', 'image/jpeg', 10, auth.uid()) returning 1) select count(*) from x$q$, '1');
select pg_temp.check('item images: marketing can''t add one', 'marketing', $q$insert into public.files (item_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000e0001', 'f.jpg', 'image/jpeg', 10, auth.uid())$q$, 'denied');
select pg_temp.check('item images: a club can''t add one', 'club', $q$insert into public.files (item_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000e0001', 'f.jpg', 'image/jpeg', 10, auth.uid())$q$, 'denied');
select pg_temp.check('item images: a factory can''t add one', 'factory', $q$insert into public.files (item_id, name, content_type, size_bytes, uploaded_by) values ('0000ace5-0000-4000-8000-0000000e0001', 'f.jpg', 'image/jpeg', 10, auth.uid())$q$, 'denied');
select pg_temp.check('files: the path goes in the item''s folder, whatever is sent', 'admin', $q$with x as (insert into public.files (item_id, name, content_type, size_bytes, uploaded_by, path) values ('0000ace5-0000-4000-8000-0000000e0001', 'f.png', 'image/png', 10, auth.uid(), 'elsewhere/x.png') returning path, id) select count(*) from x where x.path = 'items/0000ace5-0000-4000-8000-0000000e0001/front-' || x.id || '.png'$q$, '1');
insert into public.files (id, item_id, name, content_type, size_bytes, created_at) values
  ('0000ace5-0000-4000-8000-0000000e3001', '0000ace5-0000-4000-8000-0000000e0001', 'front.webp', 'image/webp', 10, now() - interval '3 days');
select pg_temp.check('files: an item image sits in items/<item>/', 'admin', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000e3001' and path = 'items/0000ace5-0000-4000-8000-0000000e0001/front-0000ace5-0000-4000-8000-0000000e3001.webp' and old_key is null$q$, '1');
select pg_temp.check('item images: a club sees them', 'club', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000e3001'$q$, '1');
select pg_temp.check('item images: a factory sees them', 'factory_b', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000e3001'$q$, '1');
select pg_temp.check('item images: marketing sees them', 'marketing', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000e3001'$q$, '1');
select pg_temp.check('item images: a designer sees them', 'designer', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000e3001'$q$, '1');
select pg_temp.check('item images: anon sees none', 'anon', $q$select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000e3001'$q$, 'denied');
select pg_temp.check('item images: marketing can''t remove one', 'marketing', $q$with x as (delete from public.files where id = '0000ace5-0000-4000-8000-0000000e3001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('item images: a club can''t remove one', 'club', $q$with x as (delete from public.files where id = '0000ace5-0000-4000-8000-0000000e3001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('item images: admin removes one, queued for deletion at its path', 'admin', $q$with x as (delete from public.files where id = '0000ace5-0000-4000-8000-0000000e3001' returning 1) select count(*) from x$q$, '1');
select pg_temp.check('item images: Submit an order gives each item''s image', 'club', $q$select count(*) from public.order_entry_items() where id = '0000ace5-0000-4000-8000-0000000e0001' and image_id = '0000ace5-0000-4000-8000-0000000e3001'$q$, '1');
select pg_temp.check('item images: the files function''s helpers aren''t for users', 'admin', $q$select count(*) from public.files_to_move(10)$q$, 'denied');
select pg_temp.check('item images: nor the removed files list', 'admin', $q$select count(*) from public.take_removed_file_keys(10)$q$, 'denied');
create function pg_temp.item_image_survives_cleanup() returns bigint language plpgsql security definer as $f$
begin
  perform private.remove_abandoned_pictures();
  return (select count(*) from public.files where id = '0000ace5-0000-4000-8000-0000000e3001');
end $f$;
select pg_temp.check('item images: the daily clean-up leaves them alone', 'admin', $q$select pg_temp.item_image_survives_cleanup()$q$, '1');
create function pg_temp.removed_item_image_key() returns bigint language plpgsql security definer as $f$
begin
  delete from public.files where id = '0000ace5-0000-4000-8000-0000000e3001';
  return (select count(*) from private.removed_files where id = '0000ace5-0000-4000-8000-0000000e3001'
          and key = 'items/0000ace5-0000-4000-8000-0000000e0001/front-0000ace5-0000-4000-8000-0000000e3001.webp');
end $f$;
select pg_temp.check('item images: a removed one is deleted from its folder', 'admin', $q$select pg_temp.removed_item_image_key()$q$, '1');

-- Admins-only projects: project 9 is admins only, owned by the admin, with a task for admin_b, a note on it and a note
-- on that task. No one but admins sees any of it, and its tasks go to admins alone. Projects 1 and 2 stay shared.
insert into public.projects (id, name, owner_id, admins_only) values
  ('0000ace5-0000-4000-8000-0000000a3009', 'Access test admins-only project', pg_temp.user_id('admin'), true);
insert into public.tasks (id, title, assignee_id, project_id) values
  ('0000ace5-0000-4000-8000-0000000a3109', 'Access test admins-only task', pg_temp.user_id('admin_b'), '0000ace5-0000-4000-8000-0000000a3009');
insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3009', 'Access test admins-only project note');
insert into public.notes (task_id, body) values ('0000ace5-0000-4000-8000-0000000a3109', 'Access test admins-only task note');
select pg_temp.check('admins-only projects: admins see it', 'admin', $q$select count(*) from public.projects where id = '0000ace5-0000-4000-8000-0000000a3009'$q$, '1');
select pg_temp.check('admins-only projects: admins see its task', 'admin', $q$select count(*) from public.tasks where project_id = '0000ace5-0000-4000-8000-0000000a3009'$q$, '1');
select pg_temp.check('admins-only projects: admins see its notes', 'admin', $q$select count(*) from public.notes where project_id = '0000ace5-0000-4000-8000-0000000a3009' or task_id = '0000ace5-0000-4000-8000-0000000a3109'$q$, '2');
do $d$
declare who text;
begin
  foreach who in array array['marketing', 'marketing_b', 'designer', 'dealer', 'athlete', 'factory', 'club'] loop
    perform pg_temp.check('admins-only projects: hidden', who, $q$select count(*) from public.projects where id = '0000ace5-0000-4000-8000-0000000a3009'$q$, '0');
    perform pg_temp.check('admins-only projects: its tasks hidden', who, $q$select count(*) from public.tasks where id = '0000ace5-0000-4000-8000-0000000a3109'$q$, '0');
    perform pg_temp.check('admins-only projects: its notes hidden', who, $q$select count(*) from public.notes where project_id = '0000ace5-0000-4000-8000-0000000a3009' or task_id = '0000ace5-0000-4000-8000-0000000a3109'$q$, '0');
    perform pg_temp.check('admins-only projects: its history hidden', who, $q$select count(*) from public.record_events where project_id = '0000ace5-0000-4000-8000-0000000a3009' or task_id = '0000ace5-0000-4000-8000-0000000a3109'$q$, '0');
  end loop;
end $d$;
select pg_temp.check('admins-only projects: Marketing still sees the shared ones', 'marketing', $q$select count(*) from public.projects where id in ('0000ace5-0000-4000-8000-0000000a3001', '0000ace5-0000-4000-8000-0000000a3002')$q$, '2');
select pg_temp.check('admins-only projects: Marketing can''t note on it', 'marketing', $q$insert into public.notes (project_id, body) values ('0000ace5-0000-4000-8000-0000000a3009', 'x')$q$, 'denied');
select pg_temp.check('admins-only projects: Marketing can''t change it', 'marketing', $q$with u as (update public.projects set name = 'x' where id = '0000ace5-0000-4000-8000-0000000a3009' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('admins-only projects: Marketing can''t add one', 'marketing', format($q$insert into public.projects (name, owner_id, admins_only) values ('x', %L, true)$q$, pg_temp.user_id('marketing')), 'denied');
select pg_temp.check('admins-only projects: Marketing can''t make theirs admins only', 'marketing', $q$update public.projects set admins_only = true where id = '0000ace5-0000-4000-8000-0000000a3001'$q$, 'denied');
select pg_temp.check('admins-only projects: Marketing can''t put a task in it', 'marketing', $q$insert into public.tasks (title, project_id) values ('x', '0000ace5-0000-4000-8000-0000000a3009')$q$, 'denied');
select pg_temp.check('admins-only projects: its task can''t go to Marketing', 'admin', format($q$update public.tasks set assignee_id = %L where id = '0000ace5-0000-4000-8000-0000000a3109'$q$, pg_temp.user_id('marketing')), 'error');
select pg_temp.check('admins-only projects: a new task in it can''t go to a designer', 'admin', format($q$insert into public.tasks (title, assignee_id, project_id) values ('x', %L, '0000ace5-0000-4000-8000-0000000a3009')$q$, pg_temp.user_id('designer')), 'error');
select pg_temp.check('admins-only projects: a Marketing task can''t move into it', 'admin', $q$update public.tasks set project_id = '0000ace5-0000-4000-8000-0000000a3009' where id = '0000ace5-0000-4000-8000-0000000a3103'$q$, 'error');
select pg_temp.check('admins-only projects: a new task in it goes to an admin', 'admin', format($q$insert into public.tasks (title, assignee_id, project_id) values ('x', %L, '0000ace5-0000-4000-8000-0000000a3009')$q$, pg_temp.user_id('admin')), 'ok');
select pg_temp.check('admins-only projects: no Delegate Admins', 'admin', format($q$insert into public.project_delegates (project_id, user_id) values ('0000ace5-0000-4000-8000-0000000a3009', %L)$q$, pg_temp.user_id('marketing')), 'error');
select pg_temp.check('admins-only projects: a Marketing owner can''t keep it', 'admin', format($q$update public.projects set owner_id = %L where id = '0000ace5-0000-4000-8000-0000000a3009'$q$, pg_temp.user_id('marketing')), 'error');
select pg_temp.check('admins-only projects: not while a Marketing user owns it', 'admin', $q$update public.projects set admins_only = true where id = '0000ace5-0000-4000-8000-0000000a3001'$q$, 'error');
select pg_temp.check('admins-only projects: not while it has Delegate Admins or others'' tasks', 'admin', $q$update public.projects set admins_only = true where id = '0000ace5-0000-4000-8000-0000000a3002'$q$, 'error');
select pg_temp.check('admins-only projects: not for a factory''s project', 'admin', $q$update public.projects set admins_only = true where id = '0000ace5-0000-4000-8000-0000000a3003'$q$, 'error');
select pg_temp.check('admins-only projects: an admin makes one admins only once it''s ready', 'admin', $q$do $x$ begin
  delete from public.project_delegates where project_id = '0000ace5-0000-4000-8000-0000000a3002';
  update public.tasks set assignee_id = auth.uid() where project_id = '0000ace5-0000-4000-8000-0000000a3002';
  update public.projects set admins_only = true where id = '0000ace5-0000-4000-8000-0000000a3002';
end $x$$q$, 'ok');
select pg_temp.check('admins-only projects: an admin shares it again', 'admin', $q$with u as (update public.projects set admins_only = false where id = '0000ace5-0000-4000-8000-0000000a3009' returning 1) select count(*) from u$q$, '1');
select pg_temp.check('admins-only projects: the @ list on its notes offers admins only', 'admin',
  $q$select count(*) from public.mentionable_people('project_id', '0000ace5-0000-4000-8000-0000000a3009') where role <> 'admin'$q$, '0');
select pg_temp.check('admins-only projects: the @ list on its tasks'' notes offers admins only', 'admin',
  $q$select count(*) from public.mentionable_people('task_id', '0000ace5-0000-4000-8000-0000000a3109') where role <> 'admin'$q$, '0');

-- Task numbers: every new task gets the next number, whoever adds it, and a task keeps its number.
select pg_temp.check('task numbers: a Marketing user''s new task gets one', 'marketing', $q$with x as (insert into public.tasks (title) values ('x') returning number) select count(*) from x where number is not null$q$, '1');
select pg_temp.check('task numbers: a Dealer''s new task gets one', 'dealer', $q$with x as (insert into public.tasks (title, assignee_id) values ('x', auth.uid()) returning number) select count(*) from x where number is not null$q$, '1');
select pg_temp.check('task numbers: no two tasks share one', 'admin', $q$select count(*) from (select number from public.tasks group by number having count(*) > 1) d$q$, '0');
select pg_temp.check('task numbers: a task keeps its number', 'admin', $q$with u as (update public.tasks set number = number + 100000 where id = '0000ace5-0000-4000-8000-0000000a3101' returning number) select count(*) from u join public.tasks t on t.id = '0000ace5-0000-4000-8000-0000000a3101' where u.number < 100000$q$, '1');
create function pg_temp.task_email_number() returns bigint language sql security definer as $f$
  select count(*) from public.tasks t where t.id = '0000ace5-0000-4000-8000-0000000a3101'
    and (private.task_email_details(t.id, t.assignee_id) ->> 'task_number')::bigint = t.number;
$f$;
select pg_temp.check('task numbers: the task email links by number', 'admin', 'select pg_temp.task_email_number()', '1');

-- Sizes per style: a line must use one of its item's style's sizes (a style with none chosen allows them all). A
-- one-size style for the checks below, with one item.
insert into public.styles (id, name, sizes) values ('0000ace5-0000-4000-8000-0000000e5091', 'Access test hats', '{One Size}');
insert into public.catalog_items (id, name, style_id) values ('0000ace5-0000-4000-8000-0000000e0091', 'Access test hat', '0000ace5-0000-4000-8000-0000000e5091');
insert into public.items (id, item_code, name, catalog_item_id, gender) values
  ('0000ace5-0000-4000-8000-0000000e0091', 'ACCESS-TEST-HAT', 'Access test hat', '0000ace5-0000-4000-8000-0000000e0091', 'unisex');
select pg_temp.check('sizes: a line in its style''s size is added', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0091', 'One Size', 1)$q$, 'ok');
select pg_temp.check('sizes: a line in a size its style doesn''t come in is refused', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0091', 'XS', 1)$q$, 'error');
select pg_temp.check('sizes: a line can''t move to an item whose style lacks its size', 'admin', $q$update public.order_items set item_id = '0000ace5-0000-4000-8000-0000000e0091' where id = '0000ace5-0000-4000-8000-0000000c0001'$q$, 'error');
select pg_temp.check('sizes: a line''s quantity still changes', 'admin', $q$with u as (update public.order_items set quantity = quantity + 1 where id = '0000ace5-0000-4000-8000-0000000c0001' returning 1) select count(*) from u$q$, '1');
select pg_temp.check('sizes: a style with no sizes chosen allows any', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', '4XL', 1)$q$, 'ok');
select pg_temp.check('sizes: a style can come in XXS', 'admin', $q$with s as (update public.styles set sizes = '{XXS,XS}' where id = '0000ace5-0000-4000-8000-0000000e5091' returning id) select count(*) from s$q$, '1');
select pg_temp.check('sizes: a line in XXS is added', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', 'XXS', 1)$q$, 'ok');
select pg_temp.check('sizes: a size not on the master list is refused', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', '5XL', 1)$q$, 'error');
select pg_temp.check('sizes: a club''s order in its style''s size is sent', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'sizes-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0091", "size": "One Size", "quantity": 2}]', '')$q$, 'ok');
select pg_temp.check('sizes: a club''s order in another size is refused', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'sizes-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0091", "size": "M", "quantity": 2}]', '')$q$, 'error');
select pg_temp.check('sizes: an order request line can''t change to a size its style lacks', 'admin', $q$update public.order_request_lines set item_id = '0000ace5-0000-4000-8000-0000000e0091' where request_id = '0000ace5-0000-4000-8000-0000000b0006'$q$, 'error');
select pg_temp.check('sizes: the order form gives a club each item''s style sizes', 'club', $q$select count(*) from public.order_entry_items() where id = '0000ace5-0000-4000-8000-0000000e0091' and style_sizes = '{One Size}'$q$, '1');
select pg_temp.check('sizes: admins change a style''s sizes', 'admin', $q$with u as (update public.styles set sizes = '{30,32,34,36}' where id = '0000ace5-0000-4000-8000-0000000e5091' returning 1) select count(*) from u$q$, '1');
select pg_temp.check('sizes: a style can''t have a size not on the master list', 'admin', $q$update public.styles set sizes = '{5XL}' where id = '0000ace5-0000-4000-8000-0000000e5091'$q$, 'error');
select pg_temp.check('sizes: clubs can''t change a style''s sizes', 'club', $q$with u as (update public.styles set sizes = '{}' where id = '0000ace5-0000-4000-8000-0000000e5091' returning 1) select count(*) from u$q$, '0');
select pg_temp.check('sizes: Marketing can''t change a style''s sizes', 'marketing', $q$with u as (update public.styles set sizes = '{}' where id = '0000ace5-0000-4000-8000-0000000e5091' returning 1) select count(*) from u$q$, '0');

-- Custom names only on styles with a name print add-on: the test hat's style has none.
select pg_temp.check('custom names: a line of a style with name print can have one', 'admin', $q$insert into public.order_items (order_id, item_id, size, custom_name, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0001', '2XL', 'KAI', 1)$q$, 'ok');
select pg_temp.check('custom names: a line of a style without name print can''t', 'admin', $q$insert into public.order_items (order_id, item_id, size, custom_name, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0091', 'One Size', 'KAI', 1)$q$, 'error');
select pg_temp.check('custom names: a line without a name is fine on any style', 'admin', $q$insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0091', 'One Size', 1)$q$, 'ok');
select pg_temp.check('custom names: a name can''t be given to a line of a style without name print', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.order_items (order_id, item_id, size, quantity) values ('0000ace5-0000-4000-8000-0000000d0001', '0000ace5-0000-4000-8000-0000000e0091', 'One Size', 1) returning id into made;
  update public.order_items set custom_name = 'KAI' where id = made;
end $d$$q$, 'error');
select pg_temp.check('custom names: a club can''t send a name for a style without name print', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'names-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0091", "size": "One Size", "quantity": 2, "custom_name": "KAI"}]', '')$q$, 'error');
select pg_temp.check('custom names: a club can send a name for a style with name print', 'club',
  $q$select public.submit_order_request('Club', 'Name', 'names-test@example.invalid', '', '', '', '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2, "custom_name": "KAI"}]', '')$q$, 'ok');

-- Admin Automation and Marketing Automation: their role, marked. Only Admin and Marketing accounts can be marked, and
-- only admins mark them.
select pg_temp.check('automation accounts: an Admin Automation account reads every account, as an admin does', 'admin_b', $q$select (count(*) > 1)::int from public.profiles$q$, '1');
select pg_temp.check('automation accounts: a Marketing Automation account reads only its own, as Marketing does', 'marketing_b', $q$select count(*) from public.profiles$q$, '1');
select pg_temp.check('automation accounts: an admin can make a Marketing account Marketing Automation', 'admin', $q$update public.profiles set automation = true where id = pg_temp.user_id('marketing')$q$, 'ok');
select pg_temp.check('automation accounts: a Club account can''t be an automation', 'admin', $q$update public.profiles set automation = true where id = pg_temp.user_id('club')$q$, 'error');
select pg_temp.check('automation accounts: an automation account can''t be given a role without an Automation level', 'admin', $q$update public.profiles set role = 'designer' where id = pg_temp.user_id('marketing_b')$q$, 'error');
select pg_temp.check('automation accounts: a Marketing Automation account can''t change its own mark', 'marketing_b', $q$with x as (update public.profiles set automation = false where id = pg_temp.user_id('marketing_b') returning 1) select count(*) from x$q$, '0');

-- Tasks given to an automation account carry the Automation label (admin_b is Admin Automation): added when it's
-- given one, kept when the labels are set from the form, and taken off when a person is given the task instead.
create function pg_temp.automation_tagged(task uuid) returns int language sql security definer as $f$
  select count(*)::int from public.task_labels tl join public.labels l on l.id = tl.label_id where tl.task_id = task and lower(l.name) = 'automation'
$f$;
select pg_temp.check('automation tasks: a task given to an automation account gets the Automation label', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Bot task', pg_temp.user_id('admin_b')) returning id into made;
  if pg_temp.automation_tagged(made) <> 1 then raise exception 'no label'; end if;
end $d$$q$, 'ok');
select pg_temp.check('automation tasks: a task given to a person doesn''t', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Person task', pg_temp.user_id('admin')) returning id into made;
  if pg_temp.automation_tagged(made) <> 0 then raise exception 'labelled'; end if;
end $d$$q$, 'ok');
select pg_temp.check('automation tasks: the label stays when the form sets other labels', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Bot task', pg_temp.user_id('admin_b')) returning id into made;
  perform public.set_labels(null, made, '{}');
  if pg_temp.automation_tagged(made) <> 1 then raise exception 'label taken off'; end if;
end $d$$q$, 'ok');
select pg_temp.check('automation tasks: the label comes off when a person is given the task', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Bot task', pg_temp.user_id('admin_b')) returning id into made;
  update public.tasks set assignee_id = pg_temp.user_id('admin') where id = made;
  if pg_temp.automation_tagged(made) <> 0 then raise exception 'label still on'; end if;
end $d$$q$, 'ok');
select pg_temp.check('automation tasks: the people list says who is an automation account', 'admin',
  $q$select count(*) from public.project_people() where automation$q$, '2');

-- Automation accounts never get emails: one queued for them is kept as cancelled, and can't be sent again.
create function pg_temp.task_emails(task uuid, wanted text) returns int language sql security definer as $f$
  select count(*)::int from public.email_outbox o where o.task_id = task and o.status = wanted
$f$;
select pg_temp.check('automation emails: a task given to an automation account sends it no email', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Bot email task', pg_temp.user_id('admin_b')) returning id into made;
  if pg_temp.task_emails(made, 'pending') <> 0 then raise exception 'an email is waiting to go'; end if;
  if pg_temp.task_emails(made, 'cancelled') < 1 then raise exception 'no cancelled email in the log'; end if;
end $d$$q$, 'ok');
select pg_temp.check('automation emails: a task given to a person still emails them', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Person email task', pg_temp.user_id('designer')) returning id into made;
  if pg_temp.task_emails(made, 'pending') < 1 then raise exception 'no email'; end if;
end $d$$q$, 'ok');
select pg_temp.check('automation emails: an email to an automation account can''t be sent again', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Bot retry task', pg_temp.user_id('admin_b')) returning id into made;
  update public.email_outbox set status = 'pending', last_error = null where task_id = made;
  if pg_temp.task_emails(made, 'pending') <> 0 then raise exception 'sent again'; end if;
end $d$$q$, 'ok');
select pg_temp.check('automation emails: making an account an automation cancels its waiting emails', 'admin', $q$do $d$ declare made uuid; begin
  update public.profiles set automation = false where id = pg_temp.user_id('marketing');
  insert into public.tasks (title, assignee_id) values ('Becomes bot task', pg_temp.user_id('marketing')) returning id into made;
  if pg_temp.task_emails(made, 'pending') < 1 then raise exception 'no email to start with'; end if;
  update public.profiles set automation = true where id = pg_temp.user_id('marketing');
  if pg_temp.task_emails(made, 'pending') <> 0 then raise exception 'still waiting'; end if;
end $d$$q$, 'ok');

-- An automation account works for a real account and shares its Scrapbook (marketing_b is Marketing Automation; it
-- works for the designer here).
select pg_temp.check('works for: an admin links an automation account to a person', 'admin',
  format($q$with x as (update public.profiles set works_for = %L where id = %L returning 1) select count(*) from x$q$, pg_temp.user_id('designer'), pg_temp.user_id('marketing_b')), '1');
-- From here on, marketing_b works for the designer, whose Scrapbook says 'From the person'.
update public.profiles set works_for = pg_temp.user_id('designer') where id = pg_temp.user_id('marketing_b');
insert into public.scrapbooks (user_id, body) values (pg_temp.user_id('designer'), 'From the person')
  on conflict (user_id) do update set body = excluded.body;
select pg_temp.check('works for: the automation reads its person''s Scrapbook', 'marketing_b', $q$select count(*) from public.scrapbooks where body = 'From the person'$q$, '1');
select pg_temp.check('works for: what the automation writes is its person''s Scrapbook', 'marketing_b', format($q$do $d$ begin
  perform public.save_scrapbook('From the bot');
  if not exists (select 1 from public.scrapbooks where user_id = %L and body = 'From the bot') then raise exception 'not the person''s'; end if;
end $d$$q$, pg_temp.user_id('designer')), 'ok');
select pg_temp.check('works for: the person still writes their own', 'designer', format($q$do $d$ begin
  perform public.save_scrapbook('Mine again');
  if not exists (select 1 from public.scrapbooks where user_id = %L and body = 'Mine again') then raise exception 'not saved'; end if;
end $d$$q$, pg_temp.user_id('designer')), 'ok');
select pg_temp.check('works for: the automation sees only the shared Scrapbook', 'marketing_b',
  format($q$select count(*) from public.scrapbooks where user_id <> %L$q$, pg_temp.user_id('designer')), '0');
select pg_temp.check('works for: others still can''t read it', 'club', $q$select count(*) from public.scrapbooks where body = 'From the person'$q$, '0');
select pg_temp.check('works for: admins still can''t read it', 'admin', $q$select count(*) from public.scrapbooks where body = 'From the person'$q$, '0');
select pg_temp.check('works for: an automation account can''t change its own link', 'marketing_b',
  format($q$with x as (update public.profiles set works_for = null where id = %L returning 1) select count(*) from x$q$, pg_temp.user_id('marketing_b')), '0');
select pg_temp.check('works for: not for another automation account', 'admin',
  format($q$update public.profiles set works_for = %L where id = %L$q$, pg_temp.user_id('admin_b'), pg_temp.user_id('marketing_b')), 'error');
select pg_temp.check('works for: only automation accounts work for someone', 'admin', format($q$do $d$ begin
  update public.profiles set works_for = %L where id = %L;
  if (select works_for from public.profiles where id = %L) is not null then raise exception 'a person works for someone'; end if;
end $d$$q$, pg_temp.user_id('admin'), pg_temp.user_id('designer'), pg_temp.user_id('designer')), 'ok');
select pg_temp.check('works for: an account others work for can''t become an automation', 'admin', format($q$do $d$ begin
  update public.profiles set works_for = %L where id = %L;
  update public.profiles set automation = true where id = %L;
end $d$$q$, pg_temp.user_id('admin'), pg_temp.user_id('marketing_b'), pg_temp.user_id('admin')), 'error');

-- Creating an order with its items in one step (Submit an order, for admins): admins only, all or nothing, with the
-- usual line rules.
create function pg_temp.made_order(wanted text) returns text language sql security definer as $f$
  select format('%s lines, %s pieces, %s notes, org %s',
    (select count(*) from public.order_items i join public.orders o on o.id = i.order_id where o.margen_order_id = wanted),
    (select coalesce(sum(i.quantity), 0) from public.order_items i join public.orders o on o.id = i.order_id where o.margen_order_id = wanted),
    (select count(*) from public.notes n join public.orders o on o.id = n.order_id where o.margen_order_id = wanted),
    (select (o.organization_id is not null)::text from public.orders o where o.margen_order_id = wanted))
$f$;
select pg_temp.check('create order: an admin creates an order with its items, merged, and its note', 'admin', $q$do $d$ begin
  perform public.create_order('ACCESS_NEW_1', '0000ace5-0000-4000-8000-0000000b0001', '{}', null, null, '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}, {"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 3}, {"item_id": "0000ace5-0000-4000-8000-0000000e0091", "size": "One Size", "quantity": 1}]', 'Call the club first');
  if pg_temp.made_order('ACCESS_NEW_1') <> '2 lines, 6 pieces, 1 notes, org true' then raise exception '%', pg_temp.made_order('ACCESS_NEW_1'); end if;
end $d$$q$, 'ok');
select pg_temp.check('create order: an admin can create one with no items yet', 'admin', $q$do $d$ begin
  perform public.create_order('ACCESS_NEW_2');
  if pg_temp.made_order('ACCESS_NEW_2') <> '0 lines, 0 pieces, 0 notes, org false' then raise exception '%', pg_temp.made_order('ACCESS_NEW_2'); end if;
end $d$$q$, 'ok');
select pg_temp.check('create order: a size the style doesn''t come in stops the whole order', 'admin', $q$do $d$ begin
  begin
    perform public.create_order('ACCESS_NEW_3', null, '{}', null, null, '[{"item_id": "0000ace5-0000-4000-8000-0000000e0001", "size": "M", "quantity": 2}, {"item_id": "0000ace5-0000-4000-8000-0000000e0091", "size": "M", "quantity": 1}]');
  exception when others then null;
  end;
  if exists (select 1 from public.orders where margen_order_id = 'ACCESS_NEW_3') then raise exception 'half an order was left'; end if;
end $d$$q$, 'ok');
select pg_temp.check('create order: a custom name on a style without name print is refused', 'admin',
  $q$select public.create_order('ACCESS_NEW_4', null, '{}', null, null, '[{"item_id": "0000ace5-0000-4000-8000-0000000e0091", "size": "One Size", "quantity": 1, "custom_name": "KAI"}]')$q$, 'error');
select pg_temp.check('create order: a Margen order ID already used is refused', 'admin',
  $q$select public.create_order((select margen_order_id from public.orders limit 1))$q$, 'error');
select pg_temp.check('create order: an Admin Automation account can, as an admin can', 'admin_b', $q$select (public.create_order('ACCESS_NEW_5') is not null)::int$q$, '1');
select pg_temp.check('create order: a club can''t', 'club', $q$select public.create_order('ACCESS_NEW_6')$q$, 'denied');
select pg_temp.check('create order: Marketing can''t', 'marketing', $q$select public.create_order('ACCESS_NEW_7')$q$, 'denied');
select pg_temp.check('create order: a factory can''t', 'factory', $q$select public.create_order('ACCESS_NEW_8')$q$, 'denied');
select pg_temp.check('create order: someone signed out can''t', 'anon', $q$select public.create_order('ACCESS_NEW_9')$q$, 'denied');

-- The search at the top of every page runs under each person's own access rules.
select pg_temp.check('search: an admin finds every order', 'admin', $q$select count(*) from public.search_everything('ACCESS_TEST', 50) where kind = 'order' and title in ('ACCESS_TEST_A', 'ACCESS_TEST_B')$q$, '2');
select pg_temp.check('search: a club finds only its own orders', 'club', $q$select count(*) from public.search_everything('ACCESS_TEST', 50) where kind = 'order' and title in ('ACCESS_TEST_A', 'ACCESS_TEST_B')$q$, '1');
select pg_temp.check('search: an admin finds an admins-only project', 'admin', $q$select count(*) from public.search_everything('admins-only project', 50) where kind = 'project'$q$, '1');
select pg_temp.check('search: Marketing doesn''t find an admins-only project', 'marketing', $q$select count(*) from public.search_everything('admins-only project', 50) where kind = 'project'$q$, '0');
select pg_temp.check('search: an admin finds a task by a note on it', 'admin', $q$select count(*) from public.search_everything('admins-only task note', 50) where kind = 'task' and detail->>'found_in' = 'note' and snippet like '%admins-only task note%'$q$, '1');
select pg_temp.check('search: Marketing doesn''t find it through the note either', 'marketing', $q$select count(*) from public.search_everything('admins-only task note', 50)$q$, '0');
select pg_temp.check('search: finds a task by its number', 'admin', $q$select count(*) from public.search_everything('#' || (select number from public.tasks where id = '0000ace5-0000-4000-8000-0000000a3109'), 50) where kind = 'task' and id = '0000ace5-0000-4000-8000-0000000a3109' and rank = 0$q$, '1');
insert into public.calls (id, title, topic, scheduled_at) values ('0000ace5-0000-4000-8000-0000000c0077', 'Zebrafinch catch-up', 'Quokkaline season plan', now());
select pg_temp.check('search: ' || w || ' finds ' || n || ' call by ' || by, w, format($q$select count(*) from public.search_everything(%L, 50) where kind = 'call'$q$, word), n)
from (values ('admin', '1'), ('marketing', '1'), ('designer', '0'), ('factory', '0'), ('club', '0'), ('athlete', '0'), ('dealer', '0')) p(w, n), (values ('title', 'zebrafinch'), ('topic', 'quokkaline')) s(by, word);
select pg_temp.check('search: someone signed out can''t search', 'anon', $q$select count(*) from public.search_everything('ACCESS_TEST')$q$, 'denied');

-- The Social calendar: admins and Marketing plan posts; only admins who are people decide.
-- 1: one post waiting. 2: options A and B waiting, C a draft. 3: approved. 4: five options. 5: a draft with no picture.
insert into public.social_slots (id, post_date, post_time) values
  ('0000ace5-0000-4000-8000-0000005c0001', '2027-01-04', '18:00'), ('0000ace5-0000-4000-8000-0000005c0002', '2027-01-05', null),
  ('0000ace5-0000-4000-8000-0000005c0003', '2027-01-06', null), ('0000ace5-0000-4000-8000-0000005c0004', '2027-01-07', null),
  ('0000ace5-0000-4000-8000-0000005c0005', '2027-01-08', null);
insert into public.social_posts (id, slot_id, option, category, title, created_by) values
  ('0000ace5-0000-4000-8000-0000005b0010', '0000ace5-0000-4000-8000-0000005c0001', 'A', 'product', 'Social one', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0020', '0000ace5-0000-4000-8000-0000005c0002', 'A', 'team', 'Social two A', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0021', '0000ace5-0000-4000-8000-0000005c0002', 'B', 'team', 'Social two B', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0022', '0000ace5-0000-4000-8000-0000005c0002', 'C', 'team', 'Social two C', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0030', '0000ace5-0000-4000-8000-0000005c0003', 'A', 'eco', 'Social three', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0040', '0000ace5-0000-4000-8000-0000005c0004', 'A', 'eco', 'Social four', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0041', '0000ace5-0000-4000-8000-0000005c0004', 'B', 'eco', 'Social four', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0042', '0000ace5-0000-4000-8000-0000005c0004', 'C', 'eco', 'Social four', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0043', '0000ace5-0000-4000-8000-0000005c0004', 'D', 'eco', 'Social four', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0044', '0000ace5-0000-4000-8000-0000005c0004', 'E', 'eco', 'Social four', pg_temp.user_id('marketing')),
  ('0000ace5-0000-4000-8000-0000005b0050', '0000ace5-0000-4000-8000-0000005c0005', 'A', 'eco', 'Social five', pg_temp.user_id('marketing'));
insert into public.files (id, social_post_id, uploaded_by, name, content_type, size_bytes)
select ('0000ace5-0000-4000-8000-0000005f' || right(p.id::text, 4))::uuid, p.id, pg_temp.user_id('marketing'), 'a.jpg', 'image/jpeg', 1000
from public.social_posts p where p.id::text like '0000ace5%' and p.title in ('Social one', 'Social two A', 'Social two B', 'Social three');
update public.social_posts set status = 'pending' where title in ('Social one', 'Social two A', 'Social two B');
update public.social_posts set status = 'approved' where title = 'Social three';
update public.social_posts set version = 1 where id::text like '0000ace5%';
insert into public.notes (id, social_post_id, body, created_by) values
  ('0000ace5-0000-4000-8000-0000005d0001', '0000ace5-0000-4000-8000-0000005b0010', 'A social comment', pg_temp.user_id('admin'));
insert into public.social_reactions (post_id, user_id, reaction) values ('0000ace5-0000-4000-8000-0000005b0010', pg_temp.user_id('admin'), 'up');
delete from public.email_outbox where social_post_id is not null;

select pg_temp.check('social: ' || w || ' reads the posts', w, $q$select count(*) from public.social_posts where title like 'Social %'$q$, '11')
from unnest(array['admin', 'admin_b', 'marketing', 'marketing_b']) w;
select pg_temp.check('social: ' || w || ' reads no ' || t, w, format('select count(*) from public.%s', q), '0')
from unnest(array['designer', 'athlete', 'dealer', 'club', 'factory']) w,
  (values ('slots', 'social_slots'), ('posts', 'social_posts'), ('reactions', 'social_reactions'),
          ('files', 'files where social_post_id is not null'), ('comments', 'notes where social_post_id is not null'),
          ('history', 'record_events where social_post_id is not null')) x(t, q);
select pg_temp.check('social: signed out reads nothing', 'anon', $q$select count(*) from public.social_posts$q$, 'denied');
select pg_temp.check('social: Marketing reads the files', 'marketing', $q$select count(*) from public.files where social_post_id::text like '0000ace5%'$q$, '4');
select pg_temp.check('social: Marketing reads the comments', 'marketing', $q$select count(*) from public.notes where id = '0000ace5-0000-4000-8000-0000005d0001'$q$, '1');
select pg_temp.check('social: Marketing reads the history', 'marketing', $q$select least(count(*), 1) from public.record_events where social_post_id = '0000ace5-0000-4000-8000-0000005b0010'$q$, '1');
select pg_temp.check('social: a file sits in its post''s folder', 'admin', $q$select count(*) from public.files where path = 'social/0000ace5-0000-4000-8000-0000005b0010/0000ace5-0000-4000-8000-0000005f0010.jpg'$q$, '1');

-- Nobody writes to the tables directly.
select pg_temp.check('social: ' || w || ' can''t set a status directly', w, $q$update public.social_posts set status = 'approved'$q$, 'denied')
from unnest(array['admin', 'marketing', 'marketing_b', 'club']) w;
select pg_temp.check('social: nobody adds a post directly', 'marketing', $q$insert into public.social_posts (slot_id, option, category, title) values ('0000ace5-0000-4000-8000-0000005c0001', 'B', 'eco', 'x')$q$, 'denied');
select pg_temp.check('social: nobody reacts as someone else', 'marketing', $q$insert into public.social_reactions (post_id, user_id, reaction) values ('0000ace5-0000-4000-8000-0000005b0010', pg_temp.user_id('admin_b'), 'up')$q$, 'denied');

-- Adding and changing posts.
select pg_temp.check('social: ' || w || ' adds a post', w, $q$select (public.save_social_post('{"type":"post","category":"eco","title":"New","ratio":"4:5","post_date":"2027-02-01"}') is not null)::int$q$, '1')
from unnest(array['admin', 'admin_b', 'marketing', 'marketing_b']) w;
select pg_temp.check('social: ' || w || ' can''t add a post', w, $q$select public.save_social_post('{"type":"post","category":"eco","title":"New","ratio":"4:5","post_date":"2027-02-01"}')$q$, 'denied')
from unnest(array['designer', 'athlete', 'dealer', 'club', 'factory', 'anon']) w;
select pg_temp.check('social: a post needs a date', 'marketing', $q$select public.save_social_post('{"type":"post","category":"eco","title":"New","ratio":"4:5"}')$q$, 'error');
select pg_temp.check('social: an option takes the next free letter', 'marketing', $q$do $d$ begin
  perform public.save_social_post('{"type":"post","category":"eco","title":"New","ratio":"4:5"}', null, '0000ace5-0000-4000-8000-0000005c0002');
  if not exists (select 1 from public.social_posts where slot_id = '0000ace5-0000-4000-8000-0000005c0002' and option = 'D') then raise exception 'not D'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: a sixth option is refused', 'marketing', $q$select public.save_social_post('{"type":"post","category":"eco","title":"New","ratio":"4:5"}', null, '0000ace5-0000-4000-8000-0000005c0004')$q$, 'error');
select pg_temp.check('social: an old version can''t overwrite', 'marketing', $q$select public.save_social_post('{"type":"post","category":"product","title":"X","ratio":"4:5","post_date":"2027-01-04"}', '0000ace5-0000-4000-8000-0000005b0010', null, 0)$q$, 'error');
select pg_temp.check('social: 2,201 characters are refused', 'marketing', $q$select public.save_social_post(jsonb_build_object('type','post','category','eco','title','New','ratio','4:5','post_date','2027-02-01','caption',repeat('a',2201)))$q$, 'error');
select pg_temp.check('social: 2,200 characters are fine', 'marketing', $q$select public.save_social_post(jsonb_build_object('type','post','category','eco','title','New','ratio','4:5','post_date','2027-02-01','caption',repeat('a',2200)))$q$, 'ok');
select pg_temp.check('social: hashtags count in the caption and the box together', 'marketing', $q$select public.save_social_post(jsonb_build_object('type','post','category','eco','title','New','ratio','4:5','post_date','2027-02-01','caption',repeat('#a ',16),'hashtags',repeat('#b ',15)))$q$, 'error');
select pg_temp.check('social: 21 tags are refused', 'marketing', $q$select public.save_social_post(jsonb_build_object('type','post','category','eco','title','New','ratio','4:5','post_date','2027-02-01','mentions',repeat('@a ',21)))$q$, 'error');
select pg_temp.check('social: a web address must be https', 'marketing', $q$select public.save_social_post('{"type":"post","category":"eco","title":"New","ratio":"4:5","post_date":"2027-02-01","product_link":"javascript:alert(1)"}')$q$, 'error');

-- What was approved is what gets posted.
select pg_temp.check('social: a new caption on an approved post waits for approval again', w, $q$do $d$ begin
  perform public.save_social_post('{"type":"post","category":"eco","title":"Social three","ratio":"4:5","post_date":"2027-01-06","caption":"New"}', '0000ace5-0000-4000-8000-0000005b0030', null, 1);
  if (select status from public.social_posts where id = '0000ace5-0000-4000-8000-0000005b0030') <> 'pending' then raise exception 'not pending'; end if;
end $d$$q$, 'ok') from unnest(array['marketing', 'admin']) w;
select pg_temp.check('social: so does a new date', 'marketing', $q$do $d$ begin
  perform public.save_social_post('{"type":"post","category":"eco","title":"Social three","ratio":"4:5","post_date":"2027-01-09"}', '0000ace5-0000-4000-8000-0000005b0030', null, 1);
  if (select status from public.social_posts where id = '0000ace5-0000-4000-8000-0000005b0030') <> 'pending' then raise exception 'not pending'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: so does another picture', 'marketing', $q$do $d$ begin
  insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000005b0030', auth.uid(), 'b.jpg', 'image/jpeg', 1000);
  if (select status from public.social_posts where id = '0000ace5-0000-4000-8000-0000005b0030') <> 'pending' then raise exception 'not pending'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: so does one picture less', 'marketing', $q$do $d$ begin
  delete from public.files where social_post_id = '0000ace5-0000-4000-8000-0000005b0030';
  if (select status from public.social_posts where id = '0000ace5-0000-4000-8000-0000005b0030') <> 'pending' then raise exception 'not pending'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: internal notes don''t', 'marketing', $q$do $d$ begin
  perform public.save_social_post('{"type":"post","category":"eco","title":"Social three","ratio":"4:5","post_date":"2027-01-06","internal_notes":"New"}', '0000ace5-0000-4000-8000-0000005b0030', null, 1);
  if (select status from public.social_posts where id = '0000ace5-0000-4000-8000-0000005b0030') <> 'approved' then raise exception 'not approved'; end if;
end $d$$q$, 'ok');

-- Pictures.
select pg_temp.check('social: ' || w || ' can''t add a picture', w, $q$insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000005b0010', auth.uid(), 'b.jpg', 'image/jpeg', 1000)$q$, 'error')
from unnest(array['designer', 'athlete', 'dealer', 'club', 'factory']) w;
select pg_temp.check('social: ' || w || ' can''t remove a picture', w, $q$with x as (delete from public.files where social_post_id is not null returning 1) select count(*) from x$q$, '0')
from unnest(array['designer', 'athlete', 'dealer', 'club', 'factory']) w;
select pg_temp.check('social: only pictures', 'marketing', $q$insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000005b0010', auth.uid(), 'b.gif', 'image/gif', 1000)$q$, 'error');
select pg_temp.check('social: 20 pictures are fine', 'marketing', $q$insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) select '0000ace5-0000-4000-8000-0000005b0050', auth.uid(), 'b.jpg', 'image/jpeg', 1000 from generate_series(1, 20)$q$, 'ok');
select pg_temp.check('social: the 21st is refused', 'marketing', $q$insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) select '0000ace5-0000-4000-8000-0000005b0050', auth.uid(), 'b.jpg', 'image/jpeg', 1000 from generate_series(1, 21)$q$, 'error');
select pg_temp.check('social: pictures are put in order', 'marketing', $q$do $d$ declare a uuid[]; begin
  insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) select '0000ace5-0000-4000-8000-0000005b0050', auth.uid(), 'b.jpg', 'image/jpeg', 1000 from generate_series(1, 3);
  select array_agg(id order by sort_order desc) into a from public.files where social_post_id = '0000ace5-0000-4000-8000-0000005b0050';
  perform public.order_social_files('0000ace5-0000-4000-8000-0000005b0050', a);
  if a <> (select array_agg(id order by sort_order) from public.files where social_post_id = '0000ace5-0000-4000-8000-0000005b0050') then raise exception 'wrong order'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: another post''s picture can''t be slipped in', 'marketing', $q$select public.order_social_files('0000ace5-0000-4000-8000-0000005b0010', array['0000ace5-0000-4000-8000-0000005f0020']::uuid[])$q$, 'error');

-- Deciding.
select pg_temp.check('social: ' || w || ' submits a post', w, $q$do $d$ begin
  insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) values ('0000ace5-0000-4000-8000-0000005b0050', auth.uid(), 'b.jpg', 'image/jpeg', 1000);
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0050', 'pending', 2);
end $d$$q$, 'ok') from unnest(array['marketing', 'marketing_b', 'admin', 'admin_b']) w;
select pg_temp.check('social: a post with no picture can''t be submitted', 'marketing', $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0050', 'pending', 1)$q$, 'error');
select pg_temp.check('social: an admin approves', 'admin', $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0010', 'approved', 1)$q$, 'ok');
select pg_temp.check('social: ' || w || ' can''t approve', w, $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0010', 'approved', 1)$q$, 'denied')
from unnest(array['marketing', 'marketing_b', 'admin_b', 'designer', 'athlete', 'dealer', 'club', 'factory', 'anon']) w;
select pg_temp.check('social: ' || w || ' can''t ask for changes', w, $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0010', 'changes_requested', 1, 'No')$q$, 'denied')
from unnest(array['marketing', 'marketing_b', 'admin_b']) w;
select pg_temp.check('social: ' || w || ' can''t choose the winner', w, $q$select public.choose_social_posts('0000ace5-0000-4000-8000-0000005c0002', array['0000ace5-0000-4000-8000-0000005b0020']::uuid[], array[1])$q$, 'denied')
from unnest(array['marketing', 'marketing_b', 'admin_b', 'club']) w;
select pg_temp.check('social: a post changed since can''t be approved', 'admin', $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0010', 'approved', 0)$q$, 'error');
select pg_temp.check('social: a draft can''t be approved', 'admin', $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0050', 'approved', 1)$q$, 'error');
select pg_temp.check('social: one of several options isn''t approved alone', 'admin', $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0020', 'approved', 1)$q$, 'error');
select pg_temp.check('social: asking for changes needs a comment', 'admin', $q$select public.set_social_status('0000ace5-0000-4000-8000-0000005b0010', 'changes_requested', 1, ' ')$q$, 'error');
select pg_temp.check('social: the comment is saved with it, in one email', 'admin', $q$do $d$ begin
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0010', 'changes_requested', 1, 'Use the blue one');
  if not exists (select 1 from public.notes where social_post_id = '0000ace5-0000-4000-8000-0000005b0010' and body = 'Use the blue one' and created_by = auth.uid()) then raise exception 'no comment'; end if;
  if (select string_agg(kind, ',') from public.email_outbox where social_post_id is not null) <> 'social_changes_requested' then raise exception 'wrong emails'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: choosing a winner leaves the others not selected', 'admin', $q$do $d$ begin
  perform public.choose_social_posts('0000ace5-0000-4000-8000-0000005c0002', array['0000ace5-0000-4000-8000-0000005b0021']::uuid[], array[1]);
  if (select string_agg(status, ',' order by option) from public.social_posts where slot_id = '0000ace5-0000-4000-8000-0000005c0002') <> 'not_selected,approved,not_selected' then raise exception 'wrong'; end if;
  if (select count(*) from public.email_outbox where kind = 'social_decided') <> 1 then raise exception 'not one email'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: two winners', 'admin', $q$do $d$ begin
  perform public.choose_social_posts('0000ace5-0000-4000-8000-0000005c0002', array['0000ace5-0000-4000-8000-0000005b0020', '0000ace5-0000-4000-8000-0000005b0021']::uuid[], array[1, 1]);
  if (select string_agg(status, ',' order by option) from public.social_posts where slot_id = '0000ace5-0000-4000-8000-0000005c0002') <> 'approved,approved,not_selected' then raise exception 'wrong'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: a draft can''t win', 'admin', $q$select public.choose_social_posts('0000ace5-0000-4000-8000-0000005c0002', array['0000ace5-0000-4000-8000-0000005b0022']::uuid[], array[1])$q$, 'error');
select pg_temp.check('social: a winner from another slot is refused', 'admin', $q$select public.choose_social_posts('0000ace5-0000-4000-8000-0000005c0002', array['0000ace5-0000-4000-8000-0000005b0010']::uuid[], array[1])$q$, 'error');
select pg_temp.check('social: Marketing schedules, takes it back, then marks it posted', 'marketing', $q$do $d$ begin
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0030', 'scheduled', 1);
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0030', 'approved', 1);
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0030', 'posted', 1, null, 'https://www.instagram.com/p/x/');
end $d$$q$, 'ok');
select pg_temp.check('social: a posted post''s pictures stay', 'marketing', $q$do $d$ begin
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0030', 'posted', 1);
  delete from public.files where social_post_id = '0000ace5-0000-4000-8000-0000005b0030';
end $d$$q$, 'error');

-- Comments, reactions, emails, deleting.
select pg_temp.check('social: Marketing comments, and the author isn''t emailed about their own', 'marketing', $q$do $d$ begin
  insert into public.notes (social_post_id, body, created_by) values ('0000ace5-0000-4000-8000-0000005b0010', 'Mine', auth.uid());
end $d$$q$, 'ok');
select pg_temp.check('social: a comment emails the author', 'admin', $q$do $d$ begin
  insert into public.notes (social_post_id, body, created_by) values ('0000ace5-0000-4000-8000-0000005b0010', 'Nice', auth.uid());
  if (select count(*) from public.email_outbox where kind = 'social_note_added' and recipient_id = pg_temp.user_id('marketing')) <> 1 then raise exception 'no email'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: Marketing doesn''t delete an admin''s comment', 'marketing', $q$with x as (delete from public.notes where id = '0000ace5-0000-4000-8000-0000005d0001' returning 1) select count(*) from x$q$, '0');
select pg_temp.check('social: ' || w || ' can''t comment', w, $q$insert into public.notes (social_post_id, body, created_by) values ('0000ace5-0000-4000-8000-0000005b0010', 'x', auth.uid())$q$, 'denied')
from unnest(array['designer', 'athlete', 'dealer', 'club', 'factory']) w;
select pg_temp.check('social: Marketing can be tagged, a designer can''t', 'admin', $q$select count(*) from public.mentionable_people('social_post_id', '0000ace5-0000-4000-8000-0000005b0010') where id in (pg_temp.user_id('marketing'), pg_temp.user_id('designer'))$q$, '1');
select pg_temp.check('social: one reaction each: replaced, then taken back', 'marketing', $q$do $d$ begin
  perform public.react_to_social_post('0000ace5-0000-4000-8000-0000005b0010', 'up');
  perform public.react_to_social_post('0000ace5-0000-4000-8000-0000005b0010', 'down');
  if (select string_agg(reaction, ',') from public.social_reactions where user_id = auth.uid()) <> 'down' then raise exception 'wrong'; end if;
  perform public.react_to_social_post('0000ace5-0000-4000-8000-0000005b0010');
  if exists (select 1 from public.social_reactions where user_id = auth.uid()) then raise exception 'still there'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: ' || w || ' can''t react', w, $q$select public.react_to_social_post('0000ace5-0000-4000-8000-0000005b0010', 'up')$q$, 'denied') from unnest(array['athlete', 'club']) w;
select pg_temp.check('social: submitting two options sends each admin one email, and none to automation', 'admin', $q$do $d$ begin
  insert into public.files (social_post_id, uploaded_by, name, content_type, size_bytes) select p, auth.uid(), 'b.jpg', 'image/jpeg', 1000 from unnest(array['0000ace5-0000-4000-8000-0000005b0040', '0000ace5-0000-4000-8000-0000005b0041']::uuid[]) p;
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('marketing'), 'role', 'authenticated')::text, true);
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0040', 'pending', 2);
  perform public.set_social_status('0000ace5-0000-4000-8000-0000005b0041', 'pending', 2);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id('admin'), 'role', 'authenticated')::text, true);
  if (select count(*) from public.email_outbox where kind = 'social_submitted' and recipient_id = pg_temp.user_id('admin')) <> 1 then raise exception 'not one'; end if;
  if exists (select 1 from public.email_outbox where kind = 'social_submitted' and recipient_id = pg_temp.user_id('admin_b') and status not in ('skipped', 'cancelled')) then raise exception 'automation emailed'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: Marketing deletes a post and its empty slot', 'marketing', $q$do $d$ begin
  perform public.delete_social_post('0000ace5-0000-4000-8000-0000005b0010');
  if exists (select 1 from public.social_slots where id = '0000ace5-0000-4000-8000-0000005c0001') or exists (select 1 from public.files where social_post_id = '0000ace5-0000-4000-8000-0000005b0010') then raise exception 'something is left'; end if;
end $d$$q$, 'ok');
select pg_temp.check('social: ' || w || ' can''t delete a post', w, $q$select public.delete_social_post('0000ace5-0000-4000-8000-0000005b0010')$q$, 'denied') from unnest(array['designer', 'club']) w;

-- Design files and reviews. Task 1: the admin's, for the designer, with a folder. Task 2: the marketing user's, for the
-- designer. Task 3: another designer's. Task 4: the admin's, a plain task for the designer from before the Design label
-- was added by itself (so without it).
insert into auth.users (id, email, aud, role) values (pg_temp.user_id('designer_b'), 'designer_b@access-test.invalid', 'authenticated', 'authenticated');
update public.profiles set role = 'designer' where id = pg_temp.user_id('designer_b');
create function pg_temp.design_task(n int) returns uuid language sql immutable as $$ select ('0000ace5-0000-4000-8000-0000000de50' || n)::uuid $$;
insert into public.tasks (id, title, assignee_id, created_by) values
  (pg_temp.design_task(1), 'Design 1', pg_temp.user_id('designer'), pg_temp.user_id('admin')),
  (pg_temp.design_task(2), 'Design 2', pg_temp.user_id('designer'), pg_temp.user_id('marketing')),
  (pg_temp.design_task(3), 'Design 3', pg_temp.user_id('designer_b'), pg_temp.user_id('admin')),
  (pg_temp.design_task(4), 'Not a design', pg_temp.user_id('designer'), pg_temp.user_id('admin'));
delete from public.task_labels where task_id = pg_temp.design_task(4);
delete from public.task_designs where task_id = pg_temp.design_task(4);
insert into public.design_locations (id, designer_id, folder_id, path) values
  ('0000ace5-0000-4000-8000-0000000de5a1', pg_temp.user_id('designer'), 'LOC-A', 'DESIGN/A'),
  ('0000ace5-0000-4000-8000-0000000de5b1', pg_temp.user_id('designer_b'), 'LOC-B', 'DESIGN/B');
update public.task_designs set location_id = '0000ace5-0000-4000-8000-0000000de5a1', folder_id = 'F-1', path = 'DESIGN/A/One' where task_id in (pg_temp.design_task(1), pg_temp.design_task(2));
update public.task_designs set location_id = '0000ace5-0000-4000-8000-0000000de5b1', folder_id = 'F-3', path = 'DESIGN/B/Three' where task_id = pg_temp.design_task(3);
-- Sends a version for review as the task's designer, then goes back to whoever the check is about.
create function pg_temp.send(n int, version text default 'V1', files jsonb default '[{"id":"x","name":"logo.ai"}]', reviewer uuid default null, who text default 'designer') returns uuid
language plpgsql security definer as $$
declare claims text := current_setting('request.jwt.claims', true); r uuid;
begin
  r := public.send_design_review(pg_temp.user_id(who), pg_temp.design_task(n), 'F-' || n || version, version, files, 'Have a look', reviewer);
  perform set_config('request.jwt.claims', claims, true);
  return r;
end $$;
-- Runs a query as someone else inside a check, for steps done by two people.
create function pg_temp.act(who text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.user_id(who), 'role', 'authenticated')::text, true) $$;

select pg_temp.check('design: ' || w || ' sees ' || n || ' tasks'' designs', w, $q$select count(*) from public.task_designs where task_id::text like '0000ace5-0000-4000-8000-0000000de50%'$q$, n)
from (values ('admin', '3'), ('marketing', '1'), ('designer', '2'), ('designer_b', '1'), ('factory', '0'), ('club', '0'), ('dealer', '0'), ('athlete', '0')) x(w, n);
select pg_temp.check('design: ' || w || ' sees ' || n || ' approved folders', w, $q$select count(*) from public.design_locations where id::text like '0000ace5-%'$q$, n)
from (values ('admin', '2'), ('marketing', '2'), ('designer', '1'), ('designer_b', '1'), ('factory', '0'), ('club', '0'), ('dealer', '0'), ('athlete', '0')) x(w, n);
select pg_temp.check('design: ' || w || ' can''t approve a folder without the function', w,
  format($q$insert into public.design_locations (designer_id, folder_id, path) values (%L, 'X', 'X')$q$, pg_temp.user_id('designer')), 'denied') from unnest(array['admin', 'marketing', 'designer', 'anon']) w;
select pg_temp.check('design: ' || w || ' can''t change a task''s folder without the function', w, $q$update public.task_designs set folder_id = 'X'$q$, 'denied') from unnest(array['admin', 'marketing', 'designer']) w;
select pg_temp.check('design: ' || w || ' can''t write a review', w, $q$update public.design_reviews set status = 'approved'$q$, 'denied') from unnest(array['admin', 'marketing', 'designer']) w;
select pg_temp.check('design: ' || w || ' can''t read who added files', w, $q$select 1 from public.design_files$q$, 'denied') from unnest(array['admin', 'designer', 'anon']) w;
select pg_temp.check('design: ' || w || ' can''t call the review step the function uses', w,
  format($q$select public.send_design_review(%L, pg_temp.design_task(1), 'F', 'V1', '[{"id":"x"}]', '', null)$q$, pg_temp.user_id('designer')), 'denied') from unnest(array['admin', 'marketing', 'designer', 'anon']) w;
select pg_temp.check('design: ' || w || ' removes a folder', w, $q$select public.remove_design_location('0000ace5-0000-4000-8000-0000000de5a1')$q$, x)
from (values ('admin', 'ok'), ('marketing', 'denied'), ('designer', 'denied'), ('factory', 'denied')) v(w, x);

-- design_access: what each may do with task 1 (the admin's), 2 (Marketing's) and 3 (another designer's).
select pg_temp.check('design access: ' || w || ' on task ' || n, w,
  format($q$do $d$ declare a jsonb := public.design_access(pg_temp.design_task(%s)); begin
    if coalesce(a ->> 'root_id', '-') || ' ' || coalesce(a ->> 'can_add', '-') || ' ' || coalesce(a ->> 'can_choose', '-') || ' ' || coalesce(a ->> 'can_delete', '-') || ' ' || coalesce(a ->> 'can_send', '-') <> %L
    then raise exception 'got %%', a; end if; end $d$$q$, n, x), 'ok')
from (values ('admin', 1, 'LOC-A true true true false'), ('designer', 1, 'LOC-A true false false true'), ('marketing', 1, '- - - - -'),
             ('designer_b', 1, '- - - - -'), ('designer', 3, '- - - - -'),
             ('designer', 4, '- - - - -'), ('admin', 4, '- - - - -'), ('factory', 1, '- - - - -'), ('club', 1, '- - - - -'), ('dealer', 1, '- - - - -'), ('athlete', 1, '- - - - -')) v(w, n, x);
select pg_temp.check('design access: Marketing sees only the task''s folder on their own task, and adds nothing', 'marketing', $q$do $d$ declare a jsonb := public.design_access(pg_temp.design_task(2)); begin
  if a ->> 'root_id' <> 'F-1' or (a ->> 'can_add')::boolean or not (a ->> 'can_choose')::boolean then raise exception 'got %', a; end if; end $d$$q$, 'ok');
select pg_temp.check('design access: none in a removed folder', 'designer', $q$do $d$ begin
  perform pg_temp.act('admin'); perform public.remove_design_location('0000ace5-0000-4000-8000-0000000de5a1'); perform pg_temp.act('designer');
  if public.design_access(pg_temp.design_task(1)) ->> 'root_id' is not null or (public.design_access(pg_temp.design_task(1)) ->> 'can_add')::boolean then raise exception 'still open'; end if;
end $d$$q$, 'ok');
create function pg_temp.disabled_designer_access() returns text language plpgsql security definer as $$ begin
  update public.profiles set disabled_at = now() where id = pg_temp.user_id('designer');
  return coalesce(public.design_access(pg_temp.design_task(1))::text, 'none'); end $$;
select pg_temp.check('design access: none for a disabled designer', 'designer', $q$do $d$ begin if pg_temp.disabled_designer_access() <> 'none' then raise exception 'open'; end if; end $d$$q$, 'ok');

-- A task given to a Designer gets the Design label by itself, and keeps it while they have it.
create function pg_temp.design_tagged(task uuid) returns int language sql security definer as $f$
  select count(*)::int from public.task_labels tl join public.labels l on l.id = tl.label_id where tl.task_id = task and l.purpose = 'design'
$f$;
select pg_temp.check('design label: added when ' || w || ' gives a designer a new task', w, $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('For the designer', pg_temp.user_id('designer')) returning id into made;
  if pg_temp.design_tagged(made) <> 1 then raise exception 'no label'; end if;
  if public.design_access(made) ->> 'designer_id' <> pg_temp.user_id('designer')::text then raise exception 'not their design'; end if;
end $d$$q$, 'ok') from unnest(array['admin', 'marketing', 'admin_b', 'marketing_b', 'designer']) w;
select pg_temp.check('design label: added when a task goes to a designer later, and stays when it leaves them', 'admin', $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('Mine first', auth.uid()) returning id into made;
  if pg_temp.design_tagged(made) <> 0 then raise exception 'labelled too early'; end if;
  update public.tasks set assignee_id = pg_temp.user_id('designer') where id = made;
  if pg_temp.design_tagged(made) <> 1 then raise exception 'no label'; end if;
  update public.tasks set assignee_id = auth.uid() where id = made;
  if pg_temp.design_tagged(made) <> 1 then raise exception 'label gone'; end if;
  perform public.set_labels(null, made, '{}');
  if pg_temp.design_tagged(made) <> 0 then raise exception 'an admin couldn''t take it off their own task'; end if;
end $d$$q$, 'ok');
select pg_temp.check('design label: ' || w || ' sets other labels on a designer''s task, and it stays', w, $q$do $d$ declare made uuid; begin
  insert into public.tasks (title, assignee_id) values ('For the designer', pg_temp.user_id('designer')) returning id into made;
  perform public.set_labels(null, made, array['0000ace5-0000-4000-8000-0000000a4001']::uuid[]);
  if pg_temp.design_tagged(made) <> 1 or (select count(*) from public.task_labels where task_id = made) < 2 then raise exception 'wrong labels'; end if;
end $d$$q$, 'ok') from unnest(array['admin', 'marketing', 'admin_b']) w;

-- Done, labels and who has the task.
select pg_temp.check('design: ' || w || ' can''t just mark a design task done', w, $q$update public.tasks set status = 'done' where id = pg_temp.design_task(2)$q$, 'denied') from unnest(array['admin', 'marketing', 'designer']) w;
select pg_temp.check('design: a task without the label is marked done as before', 'designer', $q$with x as (update public.tasks set status = 'done' where id = pg_temp.design_task(4) returning 1) select count(*) from x$q$, '1');
select pg_temp.check('design: the designer sets it in progress', 'designer', $q$with x as (update public.tasks set status = 'in_progress' where id = pg_temp.design_task(1) returning 1) select count(*) from x$q$, '1');
select pg_temp.check('design: an admin closes one with a reason', 'admin', $q$do $d$ begin perform public.close_design_task(pg_temp.design_task(1), 'Not needed');
  if (select status from public.tasks where id = pg_temp.design_task(1)) <> 'done' then raise exception 'open'; end if; end $d$$q$, 'ok');
select pg_temp.check('design: closing one needs a reason', 'admin', $q$select public.close_design_task(pg_temp.design_task(1), ' ')$q$, 'error');
select pg_temp.check('design: ' || w || ' can''t close one', w, $q$select public.close_design_task(pg_temp.design_task(2), 'x')$q$, 'denied') from unnest(array['marketing', 'designer', 'factory']) w;
select pg_temp.check('design: the designer can''t take the label off', 'designer', $q$with x as (delete from public.task_labels where task_id = pg_temp.design_task(1) returning 1) select count(*) from x$q$, '0');
select pg_temp.check('design: the label can''t be deleted', 'admin', $q$delete from public.labels where purpose = 'design'$q$, 'denied');
select pg_temp.check('design: the label can be renamed', 'admin', $q$with x as (update public.labels set name = 'Artwork', purpose = null where purpose = 'design' returning purpose) select count(*) from x where purpose = 'design'$q$, '1');
select pg_temp.check('design: another designer keeps the folder only inside their own', 'admin', $q$do $d$ declare d public.task_designs; begin
  update public.tasks set assignee_id = pg_temp.user_id('designer_b') where id = pg_temp.design_task(1);
  select * into d from public.task_designs where task_id = pg_temp.design_task(1);
  if d.designer_id <> pg_temp.user_id('designer_b') or d.folder_id is not null then raise exception 'got %', d; end if; end $d$$q$, 'ok');
select pg_temp.check('design: given to an admin, it keeps its designer and folder', 'admin', $q$do $d$ declare d public.task_designs; begin
  update public.tasks set assignee_id = auth.uid() where id = pg_temp.design_task(1);
  select * into d from public.task_designs where task_id = pg_temp.design_task(1);
  if d.designer_id <> pg_temp.user_id('designer') or d.folder_id <> 'F-1' then raise exception 'got %', d; end if; end $d$$q$, 'ok');

-- Sending for review.
select pg_temp.check('review: goes to the creator, with a note, a tag and one email, and the designer still sees it', 'designer', $q$do $d$ declare t public.tasks; begin
  perform pg_temp.send(1);
  select * into t from public.tasks where id = pg_temp.design_task(1);
  if t.assignee_id is distinct from pg_temp.user_id('admin') or t.status <> 'todo' then raise exception 'task %', t; end if;
  if (select state from public.task_designs where task_id = t.id) <> 'in_review' then raise exception 'state'; end if;
  if not exists (select 1 from public.notes where task_id = t.id and created_by = auth.uid() and body like '%logo.ai%Have a look') then raise exception 'note'; end if;
  perform pg_temp.act('admin');
  if not exists (select 1 from public.note_mentions m join public.notes n on n.id = m.note_id where n.task_id = t.id and m.user_id = auth.uid()) then raise exception 'tag'; end if;
  if (select string_agg(kind, ',') from public.email_outbox where task_id = t.id and recipient_id = auth.uid()) <> 'design_review' then raise exception 'emails'; end if;
end $d$$q$, 'ok');
select pg_temp.check('review: needs files', 'designer', $q$select pg_temp.send(1, 'V1', '[]')$q$, 'error');
select pg_temp.check('review: only the task''s designer sends it', 'designer', $q$select pg_temp.send(1, who => 'designer_b')$q$, 'denied');
select pg_temp.check('review: not a task without the label', 'designer', $q$select pg_temp.send(4)$q$, 'denied');
select pg_temp.check('review: not twice at once', 'designer', $q$do $d$ begin perform pg_temp.send(1); perform pg_temp.send(1, 'V2'); end $d$$q$, 'error');
select pg_temp.check('review: the same version again after changes, not after approval', 'designer', $q$do $d$ declare r uuid; begin
  r := pg_temp.send(1); perform pg_temp.act('admin'); perform public.decide_design_review(r, 'changes_requested', 'Wider'); perform pg_temp.act('designer');
  r := pg_temp.send(1);
  if (select state from public.task_designs where task_id = pg_temp.design_task(1)) <> 'in_review' or (select count(*) from public.design_reviews where task_id = pg_temp.design_task(1)) <> 2 then raise exception 'not sent'; end if;
  perform pg_temp.act('admin'); perform public.decide_design_review(r, 'approved', '');
  update public.tasks set status = 'in_progress' where id = pg_temp.design_task(1);
  begin perform pg_temp.send(1); raise exception 'sent an approved version' using errcode = 'XX001'; exception when raise_exception then
    if sqlerrm not like '%already approved%' then raise exception 'got %', sqlerrm using errcode = 'XX001'; end if; end;
end $d$$q$, 'ok');
select pg_temp.check('review: needs a folder that''s still approved', 'designer', $q$do $d$ begin perform pg_temp.act('admin'); perform public.remove_design_location('0000ace5-0000-4000-8000-0000000de5a1'); perform pg_temp.send(1); end $d$$q$, 'error');
create function pg_temp.creator_is(how text) returns void language plpgsql security definer as $$ begin
  if how = 'disabled' then update public.profiles set disabled_at = now() where id = pg_temp.user_id('marketing');
  else update public.profiles set automation = true, works_for = case when how = 'works for admin' then pg_temp.user_id('admin') end where id = pg_temp.user_id('marketing'); end if; end $$;
select pg_temp.check('review: from an automation''s task, goes to who it works for', 'designer', $q$do $d$ begin perform pg_temp.creator_is('works for admin'); perform pg_temp.send(2);
  if (select assignee_id from public.tasks where id = pg_temp.design_task(2)) <> pg_temp.user_id('admin') then raise exception 'wrong'; end if; end $d$$q$, 'ok');
select pg_temp.check('review: with a ' || how || ' creator, the designer chooses an admin', 'designer', format($q$do $d$ begin perform pg_temp.creator_is(%L); perform pg_temp.send(2, reviewer => pg_temp.user_id('admin')); end $d$$q$, how), 'ok') from unnest(array['disabled', 'loose automation']) how;
select pg_temp.check('review: with a disabled creator, and nobody chosen, it isn''t sent', 'designer', $q$do $d$ begin perform pg_temp.creator_is('disabled'); perform pg_temp.send(2); end $d$$q$, 'error');

-- Deciding.
create function pg_temp.decide(w text, n int, decision text, note text default null) returns void language plpgsql as $$ declare r uuid; begin
  r := pg_temp.send(n); perform pg_temp.act(w); perform public.decide_design_review(r, decision, note); end $$;
select pg_temp.check('review: ' || w || ' on task ' || n || ' says ' || dec, w, format($q$select pg_temp.decide(%L, %s, %L, 'Bigger logo')$q$, w, n, dec), x)
from (values ('admin', 1, 'approved', 'ok'), ('admin', 1, 'changes_requested', 'ok'), ('admin', 2, 'approved', 'ok'), ('marketing', 2, 'approved', 'ok'), ('marketing', 2, 'changes_requested', 'ok'),
             ('marketing', 1, 'approved', 'denied'), ('designer', 1, 'approved', 'denied'), ('designer', 1, 'changes_requested', 'denied'), ('designer', 1, 'withdrawn', 'ok'),
             ('admin', 1, 'withdrawn', 'denied'), ('designer_b', 1, 'withdrawn', 'denied'), ('factory', 1, 'approved', 'denied'), ('club', 1, 'approved', 'denied'), ('dealer', 1, 'approved', 'denied'), ('athlete', 1, 'approved', 'denied')) v(w, n, dec, x);
select pg_temp.check('review: asking for changes needs a note', 'admin', $q$select pg_temp.decide('admin', 1, 'changes_requested', ' ')$q$, 'error');
select pg_temp.check('review: an automation can''t approve', 'marketing', $q$do $d$ declare r uuid := pg_temp.send(2); begin perform pg_temp.creator_is('automation'); perform public.decide_design_review(r, 'approved'); end $d$$q$, 'denied');
select pg_temp.check('review: approved finishes the task, back with its designer, who gets one email', 'admin', $q$do $d$ declare t public.tasks; begin
  perform pg_temp.decide('admin', 1, 'approved', 'Great');
  select * into t from public.tasks where id = pg_temp.design_task(1);
  if t.status <> 'done' or t.assignee_id <> pg_temp.user_id('designer') then raise exception 'task %', t; end if;
  if (select string_agg(kind, ',') from public.email_outbox where task_id = t.id and recipient_id = pg_temp.user_id('designer') and kind <> 'task_assigned') <> 'design_approved' then raise exception 'emails'; end if;
end $d$$q$, 'ok');
select pg_temp.check('review: the designer can''t reopen an approved one', 'admin', $q$do $d$ begin perform pg_temp.decide('admin', 1, 'approved'); perform pg_temp.act('designer'); update public.tasks set status = 'todo' where id = pg_temp.design_task(1); end $d$$q$, 'denied');
select pg_temp.check('review: an admin reopens it, and the approval stays in its reviews', 'admin', $q$do $d$ begin perform pg_temp.decide('admin', 1, 'approved'); update public.tasks set status = 'todo' where id = pg_temp.design_task(1);
  if (select state from public.task_designs where task_id = pg_temp.design_task(1)) is not null or (select status from public.design_reviews where task_id = pg_temp.design_task(1)) <> 'approved' then raise exception 'wrong'; end if; end $d$$q$, 'ok');
select pg_temp.check('review: after a version is sent back, a new one can be sent', 'admin', $q$do $d$ begin perform pg_temp.decide('admin', 1, 'changes_requested', 'x'); perform pg_temp.send(1, 'V2'); end $d$$q$, 'ok');
select pg_temp.check('review: a version taken back can be sent again', 'designer', $q$do $d$ begin perform pg_temp.decide('designer', 1, 'withdrawn'); perform pg_temp.send(1); end $d$$q$, 'ok');
select pg_temp.check('review: only one decision', 'admin', $q$do $d$ declare r uuid := pg_temp.send(1); begin perform public.decide_design_review(r, 'approved'); perform public.decide_design_review(r, 'approved'); end $d$$q$, 'error');
select pg_temp.check('review: the label stays on while in review', 'admin', $q$do $d$ begin perform pg_temp.send(1); delete from public.task_labels where task_id = pg_temp.design_task(1); end $d$$q$, 'denied');
select pg_temp.check('review: a task in review can still be deleted', 'admin', $q$do $d$ begin perform pg_temp.send(1); delete from public.tasks where id = pg_temp.design_task(1); end $d$$q$, 'ok');
select pg_temp.check('review: given to Marketing by hand, they review it', 'admin', $q$do $d$ begin perform pg_temp.send(1); update public.tasks set assignee_id = pg_temp.user_id('marketing') where id = pg_temp.design_task(1);
  if (select reviewer_id from public.task_designs where task_id = pg_temp.design_task(1)) <> pg_temp.user_id('marketing') then raise exception 'wrong'; end if; end $d$$q$, 'ok');
select pg_temp.check('review: not given back to the designer by hand', 'admin', $q$do $d$ begin perform pg_temp.send(1); update public.tasks set assignee_id = pg_temp.user_id('designer') where id = pg_temp.design_task(1); end $d$$q$, 'denied');
select pg_temp.check('review: a reviewer''s note emails the designer', 'admin', $q$do $d$ begin perform pg_temp.send(1); insert into public.notes (task_id, body) values (pg_temp.design_task(1), 'Which font?');
  if not exists (select 1 from public.email_outbox where kind = 'task_note_added' and task_id = pg_temp.design_task(1) and recipient_id = pg_temp.user_id('designer')) then raise exception 'none'; end if; end $d$$q$, 'ok');

-- Asking for changes with pictures.
create function pg_temp.picture(n int) returns uuid language sql as $$
  insert into public.files (task_id, name, content_type, size_bytes, uploaded_by) values (pg_temp.design_task(n), 'client.png', 'image/png', 10, auth.uid()) returning id $$;
create function pg_temp.ask_with_picture(w text, n int, note text default 'Bigger logo') returns uuid language plpgsql as $$ declare r uuid; p uuid; begin
  r := pg_temp.send(n); perform pg_temp.act(w); p := pg_temp.picture(n); perform public.ask_design_changes(r, note, array[p]); return p; end $$;
create function pg_temp.clean_pictures() returns void language plpgsql security definer as $$ begin
  update public.files set created_at = now() - interval '3 days' where task_id = pg_temp.design_task(1);
  perform private.remove_abandoned_pictures(); end $$;
select pg_temp.check('change pictures: ' || w || ' on task ' || n, w, format($q$select pg_temp.ask_with_picture(%L, %s)$q$, w, n), x)
from (values ('admin', 1, 'ok'), ('admin', 2, 'ok'), ('marketing', 2, 'ok'), ('marketing', 1, 'denied'), ('designer', 1, 'denied'), ('designer_b', 1, 'denied'), ('factory', 1, 'denied'), ('club', 1, 'denied')) v(w, n, x);
-- Editing the comment left with a decision: its writer only, on the review and its note together.
create function pg_temp.edited(n int, w text, editor text, words text, pictures boolean default false) returns text language plpgsql security definer as $$
declare r uuid := pg_temp.send(n); p uuid;
begin
  perform pg_temp.act(w);
  if pictures then p := pg_temp.picture(n); perform public.ask_design_changes(r, 'Wider', array[p]);
  else perform public.decide_design_review(r, 'changes_requested', 'Wider'); end if;
  perform pg_temp.act(editor);
  perform public.edit_design_review_note(r, words);
  return (select x.note || ' | ' || (x.note_edited_at is not null) || ' | ' || (select string_agg(o.body, ',') from public.notes o where o.task_id = x.task_id and o.body like 'Changes needed%')
          from public.design_reviews x where x.id = r);
end $$;
select pg_temp.check('edit comment: its writer, on the version and its note', 'admin',
  $q$select (pg_temp.edited(1, 'admin', 'admin', ' Narrower ') = 'Narrower | true | Changes needed on V1: Narrower')::int$q$, '1');
select pg_temp.check('edit comment: keeps what it says of its pictures', 'admin',
  $q$select (pg_temp.edited(1, 'admin', 'admin', 'Narrower', true) = E'Narrower\n(With 1 picture.) | true | Changes needed on V1: Narrower\n(With 1 picture.)')::int$q$, '1');
select pg_temp.check('edit comment: takes a picture off, and only from that comment', 'admin', $q$do $d$ declare r uuid := pg_temp.send(1); a uuid; b uuid; other uuid; begin
  perform pg_temp.act('admin'); a := pg_temp.picture(1); b := pg_temp.picture(1); other := pg_temp.picture(1);
  perform public.ask_design_changes(r, 'Wider', array[a, b]);
  perform public.edit_design_review_note(r, 'Wider', array[a, other]);
  if exists (select 1 from public.files where id = a) or (select count(*) from public.files where id in (b, other)) <> 2 then raise exception 'wrong pictures'; end if;
  if (select note from public.design_reviews where id = r) <> E'Wider\n(With 1 picture.)' then raise exception 'count'; end if;
  perform public.edit_design_review_note(r, 'Wider', array[b]);
  if (select note from public.design_reviews where id = r) <> 'Wider' then raise exception 'none left'; end if;
  if not exists (select 1 from public.notes where task_id = pg_temp.design_task(1) and body = 'Changes needed on V1: Wider') then raise exception 'note'; end if;
end $d$$q$, 'ok');
select pg_temp.check('edit comment: another admin can''t take its pictures off', 'admin', $q$do $d$ declare r uuid := pg_temp.send(1); a uuid; begin
  perform pg_temp.act('admin'); a := pg_temp.picture(1); perform public.ask_design_changes(r, 'Wider', array[a]);
  perform pg_temp.act('admin_b'); perform public.edit_design_review_note(r, 'Wider', array[a]); end $d$$q$, 'denied');
select pg_temp.check('edit comment: a Marketing reviewer edits theirs', 'marketing',
  $q$select (pg_temp.edited(2, 'marketing', 'marketing', 'Narrower') like 'Narrower | true%')::int$q$, '1');
select pg_temp.check('edit comment: ' || w || ' can''t edit an admin''s', 'admin', format($q$select pg_temp.edited(1, 'admin', %L, 'Narrower')$q$, w), 'denied')
from unnest(array['admin_b', 'designer', 'marketing', 'factory']) w;
select pg_temp.check('edit comment: it can''t be empty', 'admin', $q$select pg_temp.edited(1, 'admin', 'admin', '  ')$q$, 'error');
select pg_temp.check('edit comment: not before a decision', 'admin', $q$do $d$ declare r uuid := pg_temp.send(1); begin perform public.edit_design_review_note(r, 'x'); end $d$$q$, 'denied');
select pg_temp.check('edit comment: nobody signed out', 'anon', $q$select public.edit_design_review_note(gen_random_uuid(), 'x')$q$, 'denied');
select pg_temp.check('change pictures: the designer can''t ask for changes', 'designer', $q$select public.ask_design_changes(pg_temp.send(1), 'x', '{}')$q$, 'denied');
select pg_temp.check('change pictures: nobody signed out', 'anon', $q$select public.ask_design_changes(gen_random_uuid(), 'x', '{}')$q$, 'denied');
select pg_temp.check('change pictures: need a note', 'admin', $q$select pg_temp.ask_with_picture('admin', 1, ' ')$q$, 'error');
select pg_temp.check('change pictures: only this task''s own', 'admin', $q$do $d$ declare r uuid := pg_temp.send(1); begin perform public.ask_design_changes(r, 'x', array[pg_temp.picture(2)]); end $d$$q$, 'error');
select pg_temp.check('change pictures: the designer sees them, others don''t, and the note says so', 'admin', $q$do $d$ declare p uuid := pg_temp.ask_with_picture('admin', 1); begin
  perform pg_temp.act('designer');
  if not exists (select 1 from public.files where id = p and design_review_id is not null) then raise exception 'designer'; end if;
  if not exists (select 1 from public.notes where task_id = pg_temp.design_task(1) and body like '%Bigger logo%With 1 picture%') then raise exception 'note'; end if;
  perform pg_temp.act('designer_b');
  if exists (select 1 from public.files where id = p) then raise exception 'other designer'; end if;
  perform pg_temp.act('factory');
  if exists (select 1 from public.files where id = p) then raise exception 'factory'; end if;
end $d$$q$, 'ok');
select pg_temp.check('change pictures: stay after the description changes and the daily cleanup, unlike loose ones', 'admin', $q$do $d$ declare p uuid := pg_temp.ask_with_picture('admin', 1); loose uuid; begin
  update public.tasks set description = 'New words' where id = pg_temp.design_task(1);
  loose := pg_temp.picture(1);
  perform pg_temp.clean_pictures();
  if not exists (select 1 from public.files where id = p) then raise exception 'gone'; end if;
  if exists (select 1 from public.files where id = loose) then raise exception 'loose one kept'; end if;
end $d$$q$, 'ok');

-- Pictures in a task's notes: whoever sees the task adds them with a note, and sees them; nobody else.
create function pg_temp.note_with_picture(n int, words text default 'See this') returns uuid language plpgsql as $$ declare p uuid; begin
  p := pg_temp.picture(n); perform public.add_task_note(pg_temp.design_task(n), words, array[p]); return p; end $$;
select pg_temp.check('note pictures: ' || w || ' on task ' || n, w, format($q$select pg_temp.note_with_picture(%s)$q$, n), x)
from (values ('designer_b', 1, 'denied'), ('factory', 1, 'denied'), ('club', 1, 'denied'), ('athlete', 1, 'denied'), ('dealer', 1, 'denied'), ('anon', 1, 'denied')) v(w, n, x);
select pg_temp.check('note pictures: ' || w || ' adds one, tied to their note', w, $q$do $d$ declare p uuid := pg_temp.note_with_picture(1); begin
  if not exists (select 1 from public.files f join public.notes n on n.id = f.note_id where f.id = p and n.body = 'See this' and n.created_by = auth.uid()) then raise exception 'not tied'; end if; end $d$$q$, 'ok')
from unnest(array['admin', 'marketing', 'designer']) w;
select pg_temp.check('note pictures: a note can be only a picture', 'designer', $q$do $d$ declare p uuid := pg_temp.note_with_picture(1, ' '); begin
  if not exists (select 1 from public.files f join public.notes n on n.id = f.note_id where f.id = p and n.body = 'Added a picture.') then raise exception 'words'; end if; end $d$$q$, 'ok');
select pg_temp.check('note pictures: an empty note without one is refused', 'admin', $q$select public.add_task_note(pg_temp.design_task(1), ' ', '{}')$q$, 'error');
select pg_temp.check('note pictures: only this task''s own, and then no note', 'admin', $q$select public.add_task_note(pg_temp.design_task(1), 'x', array[pg_temp.picture(2)])$q$, 'error');
select pg_temp.check('note pictures: at most 5', 'admin', $q$select public.add_task_note(pg_temp.design_task(1), 'x', array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()])$q$, 'error');
select pg_temp.check('note pictures: not someone else''s', 'admin', $q$do $d$ declare p uuid := pg_temp.picture(1); begin perform pg_temp.act('designer'); perform public.add_task_note(pg_temp.design_task(1), 'x', array[p]); end $d$$q$, 'error');
select pg_temp.check('note pictures: can''t be stored straight onto a note', 'designer', $q$do $d$ declare n uuid; begin
  insert into public.notes (task_id, body) values (pg_temp.design_task(1), 'x') returning id into n;
  insert into public.files (task_id, note_id, name, content_type, size_bytes, uploaded_by) values (pg_temp.design_task(1), n, 'a.png', 'image/png', 10, auth.uid()); end $d$$q$, 'denied');
select pg_temp.check('note pictures: only pictures for those who aren''t admins', 'designer', $q$insert into public.files (task_id, name, content_type, size_bytes, uploaded_by) values (pg_temp.design_task(1), 'a.pdf', 'application/pdf', 10, auth.uid())$q$, 'denied');
select pg_temp.check('note pictures: seen by who sees the task, no one else', 'admin', $q$do $d$ declare p uuid := pg_temp.note_with_picture(1); begin
  perform pg_temp.act('designer');
  if not exists (select 1 from public.files where id = p) then raise exception 'designer'; end if;
  perform pg_temp.act('designer_b');
  if exists (select 1 from public.files where id = p) then raise exception 'other designer'; end if;
end $d$$q$, 'ok');
select pg_temp.check('note pictures: stay after the description changes and the daily cleanup, and go with the note', 'admin', $q$do $d$ declare p uuid := pg_temp.note_with_picture(1); begin
  update public.tasks set description = 'New words' where id = pg_temp.design_task(1);
  perform pg_temp.clean_pictures();
  if not exists (select 1 from public.files where id = p) then raise exception 'gone'; end if;
  delete from public.notes where id = (select note_id from public.files where id = p);
  if exists (select 1 from public.files where id = p) then raise exception 'left behind'; end if;
end $d$$q$, 'ok');
create function pg_temp.note_email_says(p uuid) returns text language sql security definer as $$
  select private.task_email_details(f.task_id, pg_temp.user_id('designer'), f.note_id) ->> 'body' from public.files f where f.id = p $$;
select pg_temp.check('note pictures: the email says so', 'admin', $q$do $d$ begin
  if pg_temp.note_email_says(pg_temp.note_with_picture(1)) <> E'See this\n(With 1 picture.)' then raise exception 'email'; end if; end $d$$q$, 'ok');

-- Sending an approved design to an order.
create function pg_temp.to_order(w text, n int, ord uuid, files jsonb default '[{"id":"c1","name":"logo.ai"}]', decision text default 'approved') returns uuid language plpgsql as $$ declare r uuid; begin
  r := pg_temp.send(n); perform pg_temp.act('admin'); perform public.decide_design_review(r, decision, 'x');
  perform pg_temp.act(w); perform public.record_design_send(r, ord, files); return r; end $$;
create function pg_temp.open_order() returns uuid language sql security definer as $$
  insert into public.orders (margen_order_id) values ('ACCESS_TEST_DESIGN') returning id $$;
create function pg_temp.order_is(what uuid, how text) returns void language sql security definer as $$
  update public.orders set archived_at = case when how = 'archived' then now() end, order_status = case when how = 'cancelled' then how else order_status end where id = what $$;
select pg_temp.check('design to order: an admin sends it, the task is on the order, and both the choice and the history say so', 'admin', $q$do $d$ declare o uuid := pg_temp.open_order(); r uuid; s public.design_sends; begin
  r := pg_temp.to_order('admin', 1, o);
  if (select order_id from public.tasks where id = pg_temp.design_task(1)) is distinct from o then raise exception 'task'; end if;
  select * into s from public.design_sends where review_id = r;
  if s.order_id is distinct from o or s.order_name <> 'ACCESS_TEST_DESIGN' or s.sent_by <> auth.uid() or s.sent_by_name is null then raise exception 'send %', s; end if;
  if not exists (select 1 from public.record_events where task_id = pg_temp.design_task(1) and changes -> 'design' ->> 'to' = 'V1 sent to order ACCESS_TEST_DESIGN (1 file)') then raise exception 'history'; end if;
end $d$$q$, 'ok');
select pg_temp.check('design to order: not linked leaves the task off any order', 'admin', $q$do $d$ begin
  perform pg_temp.to_order('admin', 1, null, '[]');
  if (select order_id from public.tasks where id = pg_temp.design_task(1)) is not null then raise exception 'task'; end if;
  if (select count(*) from public.design_sends where task_id = pg_temp.design_task(1) and order_name is null) <> 1 then raise exception 'send'; end if; end $d$$q$, 'ok');
select pg_temp.check('design to order: ' || w || ' can''t', w, format($q$select pg_temp.to_order(%L, 2, pg_temp.open_order())$q$, w), 'denied') from unnest(array['marketing', 'designer', 'factory', 'club', 'dealer', 'athlete']) w;
select pg_temp.check('design to order: ' || w || ' can''t say it isn''t linked', w, format($q$select pg_temp.to_order(%L, 2, null, '[]')$q$, w), 'denied') from unnest(array['marketing', 'designer']) w;
create function pg_temp.admin_is_automation() returns void language sql security definer as $$ update public.profiles set automation = true where id = pg_temp.user_id('admin') $$;
select pg_temp.check('design to order: an automation admin can''t', 'admin', $q$do $d$ declare r uuid := pg_temp.send(1); begin perform pg_temp.act('admin'); perform public.decide_design_review(r, 'approved'); perform pg_temp.admin_is_automation(); perform public.record_design_send(r); end $d$$q$, 'denied');
select pg_temp.check('design to order: only an approved one', 'admin', $q$select pg_temp.to_order('admin', 1, pg_temp.open_order(), decision => 'changes_requested')$q$, 'error');
select pg_temp.check('design to order: not to a ' || how || ' order', 'admin', format($q$do $d$ declare o uuid := pg_temp.open_order(); begin perform pg_temp.order_is(o, %L); perform pg_temp.to_order('admin', 1, o); end $d$$q$, how), 'error') from unnest(array['archived', 'cancelled']) how;
select pg_temp.check('design to order: an order needs files', 'admin', $q$select pg_temp.to_order('admin', 1, pg_temp.open_order(), '[]')$q$, 'error');
select pg_temp.check('design to order: files need an order', 'admin', $q$select pg_temp.to_order('admin', 1, null)$q$, 'error');
select pg_temp.check('design to order: ' || w || ' sees no sends', w, format($q$do $d$ begin perform pg_temp.to_order('admin', 2, pg_temp.open_order()); perform pg_temp.act(%L); if exists (select 1 from public.design_sends) then raise exception 'seen'; end if; end $d$$q$, w), 'ok') from unnest(array['marketing', 'designer', 'factory', 'club']) w;
select pg_temp.check('design to order: ' || w || ' can''t write one directly', w, $q$update public.design_sends set order_name = 'X'$q$, 'denied') from unnest(array['admin', 'marketing', 'designer', 'anon']) w;

-- The order a task is about: its history and emails name it only to those who can open it.
create function pg_temp.order_history(w text) returns text language plpgsql as $$ declare t uuid := pg_temp.design_task(2); begin
  perform pg_temp.to_order('admin', 2, pg_temp.open_order());
  update public.tasks set order_id = null, title = 'Design 2 renamed' where id = t;
  perform pg_temp.act(w);
  return (select count(*) filter (where changes ? 'order') || ' ' || count(*) filter (where changes::text like '%ACCESS_TEST_DESIGN%') || ' ' || count(*) filter (where changes ? 'title')
          from public.record_events where task_id = t); end $$;
select pg_temp.check('order in history: an admin sees it, and the other change saved with it', 'admin', $q$select (pg_temp.order_history('admin') = '2 3 1')::int$q$, '1');
select pg_temp.check('order in history: ' || w || ' sees only the other change', w, format($q$do $d$ begin perform pg_temp.act('admin'); if pg_temp.order_history(%L) <> '0 0 1' then raise exception 'seen'; end if; end $d$$q$, w), 'ok') from unnest(array['marketing', 'designer']) w;
-- factory_b reads it first as another factory's user, then as the order's own.
create function pg_temp.order_in_email(w text, own boolean default false) returns text language sql security definer as $$
  update public.profiles set factory_id = (select factory_id from public.orders where id = '0000ace5-0000-4000-8000-0000000d0001') where own and id = pg_temp.user_id(w);
  update public.tasks set order_id = '0000ace5-0000-4000-8000-0000000d0001' where id = pg_temp.design_task(1);
  select private.task_email_details(pg_temp.design_task(1), pg_temp.user_id(w)) ->> 'margen_order_id' $$;
select pg_temp.check('order in task emails: ' || w || case when own then ', their own' else '' end, 'admin', format($q$select (coalesce(pg_temp.order_in_email(%L, %L), 'none') = %L)::int$q$, w, own, n), '1')
from (values ('admin', false, 'ACCESS_TEST_A'), ('factory_b', true, 'ACCESS_TEST_A'), ('factory_b', false, 'none'), ('marketing', false, 'none'), ('designer', false, 'none')) x(w, own, n);

-- A Marketing user linked to an athlete, for someone who does both: they save their own athlete page and their events, still
-- see every athlete, and gain nothing else. Only an admin can link them.
select pg_temp.check('marketing athlete: can''t link themselves', 'marketing',
  $q$with x as (update public.profiles set athlete_id = '0000ace5-0000-4000-8000-0000000b0003' where id = auth.uid() returning 1) select count(*) from x$q$, '0');
update public.profiles set athlete_id = '0000ace5-0000-4000-8000-0000000b0003' where id = pg_temp.user_id('marketing');
select pg_temp.check('marketing athlete: reads their own link', 'marketing',
  $q$select count(*) from public.profiles where id = auth.uid() and athlete_id = '0000ace5-0000-4000-8000-0000000b0003'$q$, '1');
select pg_temp.check('marketing athlete: still sees the other athletes', 'marketing',
  $q$select count(*) from public.athletes where id in ('0000ace5-0000-4000-8000-0000000b0003', '0000ace5-0000-4000-8000-0000000b0007')$q$, '2');
select pg_temp.check('marketing athlete: saves their own page', 'marketing',
  $q$select count(*) from (select public.save_athlete('0000ace5-0000-4000-8000-0000000b0003', '{"first_name":"Access","last_name":"Test"}', '{"top_size":"M"}')) x$q$, '1');
select pg_temp.check('marketing athlete: changes their own photo', 'marketing',
  $q$select public.can_change_athlete_photo('0000ace5-0000-4000-8000-0000000b0003')::int$q$, '1');
select pg_temp.check('marketing athlete: still sees no order', 'marketing', 'select count(*) from public.orders', '0');
select pg_temp.check('marketing athlete: still can''t delete an athlete', 'marketing',
  $q$with x as (delete from public.athletes returning 1) select count(*) from x$q$, '0');

-- Report, and undo everything above.
do $$
declare
  total int;
  failed int;
  details text;
begin
  select count(*), count(*) filter (where not passed) into total, failed from pg_temp.results;
  select string_agg(format('%s. [%s] %s: expected %s, got %s', n, who, test, expected, got), E'\n' order by n)
  into details from pg_temp.results where not passed;
  if failed = 0 then
    raise exception 'ACCESS TESTS PASSED: % checks (all test data and changes undone)', total;
  end if;
  raise exception E'ACCESS TESTS FAILED: % of % checks (all test data and changes undone)\n%', failed, total, details;
end $$;

rollback;
