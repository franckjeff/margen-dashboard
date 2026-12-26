-- One status per order, the same for every factory, instead of an order status and a production status:
--   new → sent_to_factory → factory_accepted → artwork_approved → in_production → shipped, and cancelled.
-- An order must be complete before it's sent to a factory. The factory then adds its job sheet (Red Knot) or PI (the
-- others), and the order is Accepted when MARGEN approves that file; then the factory adds its artwork, which MARGEN
-- approves too. Nobody can skip either. The steps have names of their own, so that the old "received" and "accepted" in
-- past changes can still be told apart.

-- The old rules, and what reads the old columns.
drop trigger orders_must_follow_status_flow on public.orders;
drop trigger orders_production_on_assignment on public.orders;
drop trigger orders_ship_with_production on public.orders;
drop trigger orders_queue_emails on public.orders;
drop function private.production_on_assignment();
drop function private.ship_order_with_production();
drop view public.order_list;
alter table public.orders drop constraint orders_order_status_check;
alter table public.orders drop constraint orders_production_status_check;

-- The orders there are. Not recorded as changes: nobody made them, and the past ones keep their old words.
alter table public.orders add column sent_to_factory_at timestamptz;
alter table public.orders disable trigger user;
update public.orders set order_status = case
    when order_status in ('shipped', 'cancelled') then order_status
    when order_status in ('received', 'accepted') or factory_id is null then 'new'
    when production_status is null or production_status = 'received' then 'sent_to_factory'
    when production_status in ('accepted', 'artwork_in_progress') then 'factory_accepted'
    else 'in_production'
  end;
alter table public.orders enable trigger user;
alter table public.orders alter column order_status set default 'new';
alter table public.orders add constraint orders_order_status_check check (order_status in
  ('new', 'sent_to_factory', 'factory_accepted', 'artwork_approved', 'in_production', 'shipped', 'cancelled'));
alter table public.orders drop column production_status;

-- Badge colors: one list. A step takes the color of the one it replaces.
alter table public.status_colors drop constraint status_colors_known_status;
alter table public.status_colors drop constraint status_colors_kind_check;
delete from public.status_colors where kind = 'production' and status not in ('accepted', 'artwork_in_progress');
update public.status_colors set status = case status when 'received' then 'new' when 'accepted' then 'sent_to_factory' else status end where kind = 'order';
update public.status_colors set kind = 'order', status = case status when 'accepted' then 'factory_accepted' else 'artwork_approved' end where kind = 'production';
alter table public.status_colors add constraint status_colors_kind_check check (kind = 'order');
alter table public.status_colors add constraint status_colors_known_status check (status in
  ('new', 'sent_to_factory', 'factory_accepted', 'artwork_approved', 'in_production', 'shipped', 'cancelled'));

-- What each factory sends to agree to an order: a job sheet or a PI (proforma invoice).
alter table public.factories add column order_document text not null default 'pi' check (order_document in ('job_sheet', 'pi'));
update public.factories set order_document = 'job_sheet' where name ilike 'red knot%';
create or replace function private.limit_factory_user_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select private.is_admin()) or auth.uid() is null then
    return new;
  end if;
  if new.name is distinct from old.name or new.created_at is distinct from old.created_at or new.id is distinct from old.id then
    raise exception 'You can change your factory''s description and address. Ask MARGEN to change its name.' using errcode = '42501';
  end if;
  if new.order_document is distinct from old.order_document then
    raise exception 'Ask MARGEN to change whether your factory sends a job sheet or a PI.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Factory Files has two parts of its own: the job sheet or PI (document), and the factory's artwork.
alter table public.order_file_events drop constraint order_file_events_part_check;
alter table public.order_file_events add constraint order_file_events_part_check
  check (part in ('artwork', 'margen', 'factory', 'document', 'factory_artwork'));

-- The files MARGEN approved on an order: one job sheet or PI, then the artwork, often several files approved together.
-- The files stay in OneDrive. Apart from
-- the order, whose row its factory and club can read: order_approvals_state() shows the factory its own part of it.
create table public.order_approvals (
  order_id uuid not null references public.orders (id) on delete cascade,
  step text not null check (step in ('document', 'artwork')),
  item_id text not null,
  file_name text not null,
  approved_at timestamptz not null default now(),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_by_name text,
  primary key (order_id, step, item_id)
);
create index order_approvals_approved_by_idx on public.order_approvals (approved_by);
alter table public.order_approvals enable row level security;
revoke all on public.order_approvals from anon, authenticated;
grant select on public.order_approvals to authenticated;
create trigger read_only_while_viewing_as before insert or update or delete on public.order_approvals
  for each statement execute function private.refuse_while_viewing_as();
create policy "Admins read order approvals" on public.order_approvals
  for select to authenticated using ((select private.is_admin()));

create or replace function private.order_status_label(status text) returns text
language sql immutable set search_path = '' as $$
  select case status when 'factory_accepted' then 'Accepted'
    else upper(left(status, 1)) || replace(substr(status, 2), '_', ' ') end;
$$;
drop function private.status_label(text);

-- The flow. Everyone moves an order one step at a time, either way; an order can be cancelled until it ships.
create or replace function private.check_status_flow() returns trigger
language plpgsql set search_path = '' as $$
declare
  steps constant text[] := array['new', 'sent_to_factory', 'factory_accepted', 'artwork_approved', 'in_production', 'shipped'];
  moved boolean;
  missing text[] := '{}';
begin
  if tg_op = 'INSERT' then
    -- Only admins add orders: anyone else gets the permission error from the row rules instead.
    if auth.uid() is null or not (select private.is_admin()) then
      return new;
    end if;
    if new.order_status <> 'new' or new.factory_id is not null then
      raise exception 'A new order starts as New, with no factory.' using errcode = '23514';
    end if;
    if new.archived_at is not null then
      raise exception 'Only Shipped orders can be archived.' using errcode = '23514';
    end if;
    return new;
  end if;

  -- The factory and the status go together: choosing a factory, or another one, sends the order to it, and taking the
  -- factory off makes the order New again, as does going back to New.
  moved := new.factory_id is distinct from old.factory_id;
  if moved and new.order_status = old.order_status then
    if new.factory_id is null and old.order_status in ('sent_to_factory', 'factory_accepted') then
      new.order_status := 'new';
    elsif new.factory_id is not null and old.order_status not in ('shipped', 'cancelled') then
      new.order_status := 'sent_to_factory';
    end if;
  end if;
  if new.order_status = 'new' then
    new.factory_id := null;
    new.sent_to_factory_at := null;
  elsif new.order_status = 'sent_to_factory' and (moved or old.order_status = 'new') then
    new.sent_to_factory_at := now();
  else
    new.sent_to_factory_at := old.sent_to_factory_at;
  end if;

  -- Changes from outside the app aren't checked.
  if auth.uid() is null then
    return new;
  end if;

  -- Archiving: only a Shipped order, whose status and factory then stay as they are until it's unarchived.
  if old.archived_at is null and new.archived_at is not null and new.order_status <> 'shipped' then
    raise exception 'Only Shipped orders can be archived.' using errcode = '23514';
  end if;
  if old.archived_at is not null and new.archived_at is not null
     and (new.order_status <> old.order_status or new.factory_id is distinct from old.factory_id) then
    raise exception 'Order % is archived: unarchive it before changing its status or factory.', old.margen_order_id using errcode = '23514';
  end if;

  if new.order_status <> old.order_status or moved then
    if old.order_status in ('shipped', 'cancelled') and (moved or old.order_status = 'cancelled') then
      raise exception 'Order % is %: it can''t change any more.', old.margen_order_id, private.order_status_label(old.order_status)
        using errcode = '23514';
    end if;
    if new.order_status = 'cancelled' then
      if old.order_status = 'shipped' then
        raise exception 'Order % has shipped, so it can''t be cancelled.', old.margen_order_id using errcode = '23514';
      end if;
    elsif moved and new.factory_id is null and new.order_status <> 'new' then
      raise exception 'The artwork of order % is approved, so it can''t be taken off its factory; move it to another factory instead.', old.margen_order_id
        using errcode = '23514';
    elsif moved and new.factory_id is not null and new.order_status <> 'sent_to_factory' then
      raise exception 'An order starts at Sent to factory with its factory.' using errcode = '23514';
    elsif not moved and abs(array_position(steps, new.order_status) - array_position(steps, old.order_status)) <> 1 then
      raise exception 'An order can''t go from % to %: it moves one step at a time.',
        private.order_status_label(old.order_status), private.order_status_label(new.order_status) using errcode = '23514';
    end if;
  end if;

  -- Complete before a factory gets it: who it's for, what to make, and where and to whom it ships.
  if old.order_status = 'new' and new.order_status = 'sent_to_factory' then
    if new.factory_id is null then
      raise exception 'Choose the factory to send order % to.', new.margen_order_id using errcode = '23514';
    end if;
    if new.organization_id is null then
      missing := missing || 'an organization'::text;
    elsif not exists (select 1 from public.organization_contacts l join public.contacts c on c.id = l.contact_id
                      where l.organization_id = new.organization_id and l.is_default and coalesce(btrim(c.email), '') <> '') then
      missing := missing || 'a contact with an email for its organization'::text;
    end if;
    if not exists (select 1 from public.order_items i where i.order_id = new.id) then
      missing := missing || 'items'::text;
    end if;
  end if;
  -- Once a factory has it, the delivery details can change but not be taken away.
  if new.order_status in ('sent_to_factory', 'factory_accepted', 'artwork_approved', 'in_production')
     and (old.order_status = 'new'
       or (new.delivery_name, new.delivery_phone, new.delivery_address_line1, new.delivery_city, new.delivery_country) is distinct from
          (old.delivery_name, old.delivery_phone, old.delivery_address_line1, old.delivery_city, old.delivery_country))
     and (coalesce(btrim(new.delivery_name), '') = '' or coalesce(btrim(new.delivery_phone), '') = ''
       or coalesce(btrim(new.delivery_address_line1), '') = '' or coalesce(btrim(new.delivery_city), '') = ''
       or coalesce(btrim(new.delivery_country), '') = '') then
    missing := missing || 'its delivery details (recipient, phone, address line 1, city and country)'::text;
  end if;
  if cardinality(missing) > 0 then
    raise exception 'Order % must be complete for a factory. It needs %.', new.margen_order_id, array_to_string(missing, ', ')
      using errcode = '23514';
  end if;

  -- approve_order_files() records the approval, then moves the order: nothing else can.
  if old.order_status = 'sent_to_factory' and new.order_status = 'factory_accepted'
     and not exists (select 1 from public.order_approvals a where a.order_id = new.id and a.step = 'document') then
    raise exception 'Order % is Accepted by approving its factory''s job sheet or PI.', new.margen_order_id using errcode = '23514';
  end if;
  if old.order_status = 'factory_accepted' and new.order_status = 'artwork_approved'
     and not exists (select 1 from public.order_approvals a where a.order_id = new.id and a.step = 'artwork') then
    raise exception 'Approve the artwork file of order % to move it on.', new.margen_order_id using errcode = '23514';
  end if;

  -- Shipped needs the shipping method and the tracker, with the actual shipping date (today if it's empty). Once shipped,
  -- they can be changed but not taken away. This holds for admins as well as factories.
  if new.order_status = 'shipped' and old.order_status <> 'shipped' then
    new.actual_ship_date := coalesce(new.actual_ship_date, current_date);
    if coalesce(btrim(new.shipping_method), '') = '' or coalesce(btrim(new.tracking_number), '') = '' then
      raise exception 'Order % needs its shipping method and tracker before it''s marked Shipped.', new.margen_order_id using errcode = '23514';
    end if;
  elsif new.order_status = 'shipped' and (
       (new.actual_ship_date is null and old.actual_ship_date is not null)
    or (coalesce(btrim(new.shipping_method), '') = '' and coalesce(btrim(old.shipping_method), '') <> '')
    or (coalesce(btrim(new.tracking_number), '') = '' and coalesce(btrim(old.tracking_number), '') <> '')) then
    raise exception 'Order % has shipped: its actual shipping date, shipping method and tracker can be changed but not removed.',
      new.margen_order_id using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger orders_must_follow_status_flow before insert or update on public.orders
  for each row execute function private.check_status_flow();

-- A factory moves its own steps, and undoes them: In production and Shipped. Sending an order, and approving its job
-- sheet or PI and its artwork, are MARGEN's.
create or replace function private.limit_factory_order_changes() returns trigger
language plpgsql set search_path = '' as $$
declare
  allowed text[] := array['factory_order_id', 'order_status', 'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number'];
begin
  -- Only factory users are limited; admins and changes from outside the app are not.
  if (select private.my_factory()) is null then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Factories can only change the factory order ID, the status and the shipping details.' using errcode = '42501';
  end if;
  if new.order_status <> old.order_status and (old.order_status, new.order_status) not in (
      ('artwork_approved', 'in_production'), ('in_production', 'artwork_approved'),
      ('in_production', 'shipped'), ('shipped', 'in_production')) then
    raise exception '%', case
        when new.order_status <> 'sent_to_factory' and old.order_status = 'sent_to_factory' then 'MARGEN approves your job sheet or PI first: add it to the order.'
        when new.order_status <> 'sent_to_factory' and old.order_status = 'factory_accepted' then 'MARGEN approves the artwork before production starts: add it to the order.'
        else 'Only MARGEN can change the order from ' || private.order_status_label(old.order_status) || ' to '
          || private.order_status_label(new.order_status) || '.' end using errcode = '42501';
  end if;
  return new;
end;
$$;

-- The files that can be approved for a step: added through the Dashboard since the order went to its factory, and not
-- deleted since. Files put straight in OneDrive aren't known here.
create function private.approvable_files(o public.orders, step text)
returns table (item_id text, name text, added_at timestamptz, added_by text)
language sql stable security definer set search_path = '' as $$
  select a.item_id, a.name, a.changed_at, a.changed_by_name from public.order_file_events a
  where a.order_id = o.id and a.action = 'added'
    and a.part = case approvable_files.step when 'document' then 'document' when 'artwork' then 'factory_artwork' end
    and a.changed_at >= coalesce(o.sent_to_factory_at, '-infinity')
    and not exists (select 1 from public.order_file_events d
                    where d.order_id = a.order_id and d.item_id = a.item_id and d.action = 'deleted' and d.changed_at >= a.changed_at);
$$;
revoke all on function private.approvable_files(public.orders, text) from public, anon, authenticated;

-- MARGEN approves the job sheet or PI, one file, which makes the order Accepted; or the artwork, all its files together,
-- which makes it Artwork approved.
create function public.approve_order_files(order_id uuid, step text, item_ids text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  wanted text[] := (select array_agg(distinct i) from unnest(approve_order_files.item_ids) i where i is not null);
  approved int;
  document constant boolean := approve_order_files.step = 'document';
begin
  if not private.is_admin() then
    raise exception 'Only MARGEN can approve an order''s files.' using errcode = '42501';
  end if;
  if approve_order_files.step is null or approve_order_files.step not in ('document', 'artwork') or wanted is null then
    raise exception 'Say which files to approve.' using errcode = '23514';
  end if;
  if document and cardinality(wanted) > 1 then
    raise exception 'Approve one job sheet or PI.' using errcode = '23514';
  end if;
  select * into o from public.orders x where x.id = approve_order_files.order_id for update;
  if o.id is null then
    raise exception 'That order no longer exists.';
  end if;
  if o.order_status <> (case when document then 'sent_to_factory' else 'factory_accepted' end) then
    raise exception '%: order % is %.',
      case when document then 'The job sheet or PI is approved once the order is with its factory' else 'The artwork is approved after the job sheet or PI' end,
      o.margen_order_id, private.order_status_label(o.order_status) using errcode = '23514';
  end if;
  delete from public.order_approvals a where a.order_id = o.id and a.step = approve_order_files.step;
  insert into public.order_approvals (order_id, step, item_id, file_name, approved_by, approved_by_name)
  select distinct on (f.item_id) o.id, approve_order_files.step, f.item_id, f.name, auth.uid(), private.profile_name(auth.uid())
  from private.approvable_files(o, approve_order_files.step) f where f.item_id = any (wanted);
  get diagnostics approved = row_count;
  if approved <> cardinality(wanted) then
    raise exception 'A file can''t be approved: it was deleted, or not added to order % through the Dashboard.', o.margen_order_id using errcode = '23514';
  end if;
  update public.orders x set order_status = case when document then 'factory_accepted' else 'artwork_approved' end where x.id = o.id;
end;
$$;

-- What the order page shows about both files, to admins and the order's own factory (without who at MARGEN approved).
create function public.order_approvals_state(order_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.orders;
  admin constant boolean := private.is_admin();
begin
  select * into o from public.orders x where x.id = order_approvals_state.order_id;
  if not coalesce(admin, false) and (o.factory_id is null or private.my_factory() is distinct from o.factory_id) then
    raise exception 'Only MARGEN and the order''s factory can see this.' using errcode = '42501';
  end if;
  if o.id is null then
    return null;
  end if;
  return (
    select jsonb_build_object('document_name', (select f.order_document from public.factories f where f.id = o.factory_id))
      || jsonb_object_agg(s.step, jsonb_build_object(
           'files', coalesce((select jsonb_agg(jsonb_build_object('item_id', f.item_id, 'name', f.name, 'added_at', f.added_at) order by f.added_at desc)
                              from private.approvable_files(o, s.step) f), '[]'::jsonb),
           -- Approved together, so by one person at one time. Null when nothing is.
           'approved', (select jsonb_build_object('files', jsonb_agg(jsonb_build_object('item_id', a.item_id, 'name', a.file_name) order by a.file_name),
                                                  'at', max(a.approved_at), 'by', case when admin then max(a.approved_by_name) end)
                        from public.order_approvals a where a.order_id = o.id and a.step = s.step having count(*) > 0)))
    from (values ('document'), ('artwork')) s(step));
end;
$$;
revoke all on function public.approve_order_files(uuid, text, text[]), public.order_approvals_state(uuid) from public, anon;
grant execute on function public.approve_order_files(uuid, text, text[]), public.order_approvals_state(uuid) to authenticated;

-- Back before an approval, or at another factory: it needs approving again.
create function private.clear_order_approvals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.order_approvals a
  where a.order_id = new.id and (a.step = 'artwork' or new.order_status <> 'factory_accepted');
  return null;
end;
$$;
revoke all on function private.clear_order_approvals() from public, anon, authenticated;
create trigger orders_clear_order_approvals after update on public.orders for each row
  when (new.order_status is distinct from old.order_status and new.order_status in ('new', 'sent_to_factory', 'factory_accepted'))
  execute function private.clear_order_approvals();

-- The email to admins when a factory adds files says which they are: the job sheet or PI, the artwork, or others.
create or replace function private.queue_job_sheet_emails() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.action <> 'added' or new.part not in ('factory', 'document', 'factory_artwork')
     or (select p.role from public.profiles p where p.id = new.changed_by) is distinct from 'factory' then
    return null;
  end if;
  insert into public.email_outbox (kind, order_id, recipient_id, recipient_name, recipient_email, send_after)
  select 'job_sheet_added', new.order_id, p.id, nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         lower(btrim(p.email)), now() + interval '5 minutes'
  from public.profiles p
  where p.role = 'admin' and p.disabled_at is null and coalesce(btrim(p.email), '') <> ''
    and not exists (select 1 from public.email_outbox x
                    where x.kind = 'job_sheet_added' and x.order_id = new.order_id and x.recipient_id = p.id
                      and x.status in ('pending', 'sending'));
  return null;
end;
$$;

create or replace function private.job_sheet_email_details(order_id uuid, recipient_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with added as (
    select e.name, e.part, e.changed_at, e.changed_by_name
    from public.order_file_events e join public.profiles p on p.id = e.changed_by
    where e.order_id = job_sheet_email_details.order_id and e.action = 'added' and e.part in ('factory', 'document', 'factory_artwork')
      and p.role = 'factory' and e.changed_at > now() - interval '1 day'
  ), latest as (
    -- One email is about one kind of file: the job sheet or PI, or the artwork, before any others.
    select a.part from added a order by a.part = 'factory', a.changed_at desc limit 1
  )
  select private.email_details(job_sheet_email_details.order_id, null, job_sheet_email_details.recipient_id, null)
    || jsonb_build_object(
         'order_id', job_sheet_email_details.order_id,
         'added', (select case l.part when 'factory_artwork' then 'artwork'
                     when 'document' then (select f.order_document from public.orders o join public.factories f on f.id = o.factory_id
                                           where o.id = job_sheet_email_details.order_id) end from latest l),
         'files', (select string_agg(a.name, E'\n' order by a.changed_at) from added a join latest l using (part)),
         'added_by', (select string_agg(distinct a.changed_by_name, ', ') from added a join latest l using (part)));
$$;

create or replace function private.queue_order_emails() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.factory_id is not null and (tg_op = 'INSERT' or new.factory_id is distinct from old.factory_id) then
    if tg_op = 'UPDATE' then
      perform private.cancel_waiting_emails('order_assigned', new.id);
    end if;
    perform private.queue_default_contact_email('order_assigned', new.id, new.factory_id, null);
  elsif tg_op = 'UPDATE' and new.factory_id is null and old.factory_id is not null then
    perform private.cancel_waiting_emails('order_assigned', new.id);
  end if;

  if new.order_status = 'shipped' and new.organization_id is not null
     and (tg_op = 'INSERT' or old.order_status <> 'shipped') then
    perform private.queue_default_contact_email('order_shipped', new.id, null, new.organization_id);
  elsif tg_op = 'UPDATE' and old.order_status = 'shipped' and new.order_status <> 'shipped' then
    perform private.cancel_waiting_emails('order_shipped', new.id);
  end if;
  return null;
end;
$$;
create trigger orders_queue_emails after insert or update of factory_id, order_status, organization_id on public.orders
  for each row execute function private.queue_order_emails();

create or replace function public.factory_open_order_count(f public.factories) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.orders
  where factory_id = f.id and archived_at is null and order_status not in ('shipped', 'cancelled')
$$;

create or replace function public.my_order_counts() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'orders', (select count(*) from public.orders),
    -- Orders in each status now, leaving out archived ones, as on the Orders pages.
    'order_statuses', coalesce((
      select jsonb_object_agg(order_status, n)
      from (select order_status, count(*) as n from public.orders where archived_at is null group by order_status) s
    ), '{}'::jsonb))
$$;

create or replace function public.factory_order_counts(factory uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'orders', (select count(*) from public.orders where factory_id = factory),
    'order_statuses', coalesce((
      select jsonb_object_agg(order_status, n)
      from (select order_status, count(*) as n from public.orders where factory_id = factory and archived_at is null group by order_status) s
    ), '{}'::jsonb))
$$;

-- The other functions that read the old statuses: only those words change in them.
do $$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('private.keep_shipped_delivery()', 'old.production_status = ''shipped''', 'old.order_status = ''shipped'''),
    ('private.fill_order_delivery()', 'coalesce(new.production_status, '''') = ''shipped''', 'new.order_status = ''shipped'''),
    ('private.follow_organization_delivery(uuid)', 'and o.order_status = ''received''', 'and o.order_status = ''new'''),
    ('private.follow_organization_delivery(uuid)', 'and coalesce(o.production_status, '''') <> ''shipped''', ''),
    ('private.email_details(uuid,uuid,uuid,uuid)', '''production_status'', o.production_status,', ''),
    ('public.search_everything(text,integer)', '''production'', o.production_status, ', ''),
    ('private.log_order_event()', '''order_status'', ''production_status'',', '''order_status'','),
    ('private.email_details(uuid,uuid,uuid,uuid)', '''factory_name'', f.name,', '''factory_name'', f.name, ''order_document'', f.order_document,'),
    ('private.log_order_event()', '  if tg_op = ''UPDATE'' and changes = ', '  -- The files MARGEN approved with the step.
  if changes -> ''order_status'' ->> ''to'' in (''factory_accepted'', ''artwork_approved'') then
    field := case when new.order_status = ''artwork_approved'' then ''artwork'' else ''document'' end;
    if (field, old_row ->> ''order_status'') in ((''document'', ''sent_to_factory''), (''artwork'', ''factory_accepted'')) then
      select string_agg(a.file_name, '', '' order by a.file_name) into new_name from public.order_approvals a where a.order_id = new.id and a.step = field;
      if new_name is not null then
        field := case when field = ''artwork'' then ''artwork_approved''
          else (select f.order_document || ''_approved'' from public.factories f where f.id = new.factory_id) end;
        changes := changes || jsonb_build_object(field, jsonb_build_object(''from'', null, ''to'', new_name));
      end if;
    end if;
  end if;

  if tg_op = ''UPDATE'' and changes = ')
  ) c(fn, was, becomes) loop
    body := pg_get_functiondef(change.fn::regprocedure);
    if position(change.was in body) = 0 then
      raise exception 'Not found in %: %', change.fn, change.was;
    end if;
    execute replace(body, change.was, change.becomes);
  end loop;
end $$;

-- The order lists' view, sorted and searched by the one status. Searching the old "received" still finds New orders.
create view public.order_list with (security_invoker = true) as
select o.id, o.margen_order_id, o.factory_order_id, o.organization_id, o.created_at, o.order_status, o.factory_id,
  o.estimated_ship_date, o.actual_ship_date, o.shipping_method, o.tracking_number, o.archived_at, o.organization_name, o.pieces,
  o.margen_order_id collate public.natural_sort as sort_id,
  o.factory_order_id collate public.natural_sort as sort_factory_order,
  coalesce((select g.name from public.organizations g where g.id = o.organization_id), o.organization_name) collate public.natural_sort as sort_organization,
  (select f.name from public.factories f where f.id = o.factory_id) collate public.natural_sort as sort_factory,
  array_position(array['new', 'sent_to_factory', 'factory_accepted', 'artwork_approved', 'in_production', 'shipped', 'cancelled'], o.order_status) as sort_status,
  exists (select 1 from public.organization_contacts l join public.contacts c on c.id = l.contact_id
          where l.organization_id = o.organization_id and l.is_default and coalesce(c.email, '') <> '') as order_has_contact_email,
  lower(concat_ws(' ', o.margen_order_id, o.factory_order_id,
    coalesce((select g.name from public.organizations g where g.id = o.organization_id), o.organization_name),
    (select f.name from public.factories f where f.id = o.factory_id),
    case o.order_status when 'new' then 'New Received' when 'sent_to_factory' then 'Sent to factory' when 'factory_accepted' then 'Accepted'
      when 'artwork_approved' then 'Artwork approved' when 'in_production' then 'In production' when 'shipped' then 'Shipped'
      when 'cancelled' then 'Cancelled' end)) as search_text,
  o.addon_ids,
  -- What an order needs before it can be sent to a factory: New orders marks the ones that are ready.
  o.delivery_name, o.delivery_phone, o.delivery_address_line1, o.delivery_city, o.delivery_country
from public.orders o;
revoke all on public.order_list from anon, authenticated;
grant select on public.order_list to authenticated;
