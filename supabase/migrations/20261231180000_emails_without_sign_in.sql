-- Emails to a factory's or club's contact who can't sign in: no Dashboard button, and a new order lists its items.
-- The email's details say whether the contact can open the order (can_open), checked as it's sent, so a contact given an
-- account later gets the button from then on. The templates (send-emails/templates.ts) do the rest; without can_open they
-- write the email with its button, as before.

-- Whether a contact has a working account that can open an order: by the account's contact, or by its email address.
create function private.contact_opens_order(contact_id uuid, order_id uuid)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.contacts c
    join public.profiles p on p.contact_id = c.id or lower(btrim(p.email)) = lower(btrim(c.email))
    join public.orders o on o.id = contact_opens_order.order_id
    where c.id = contact_opens_order.contact_id and p.disabled_at is null
      and (p.role = 'admin'
        or (p.role = 'factory' and p.factory_id = o.factory_id)
        or (p.role = 'club' and (p.organization_id = o.organization_id
          or exists (select 1 from public.organization_contacts oc
                     where oc.contact_id = p.contact_id and oc.organization_id = o.organization_id)))));
$$;
revoke execute on function private.contact_opens_order(uuid, uuid) from public, anon, authenticated;

-- An order's items, as its page shows them to its factory: name, item ID, size, pieces and custom name. No prices.
create function private.order_email_items(order_id uuid)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'code', i.item_code, 'size', oi.size,
                                               'quantity', oi.quantity, 'custom_name', oi.custom_name)
           order by s.position, c.position, i.name, i.item_code, array_position(private.sizes(), oi.size), oi.custom_name nulls first),
         '[]'::jsonb)
  from public.order_items oi
  join public.items i on i.id = oi.item_id
  left join public.catalog_items c on c.id = i.catalog_item_id
  left join public.styles s on s.id = c.style_id
  where oi.order_id = order_email_items.order_id;
$$;
revoke execute on function private.order_email_items(uuid) from public, anon, authenticated;

create or replace function private.email_details(order_id uuid, order_request_id uuid, recipient_id uuid, contact_id uuid)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  select case
    when email_details.order_id is not null then (
      select jsonb_build_object(
        'margen_order_id', o.margen_order_id,
        'factory_order_id', o.factory_order_id,
        'order_status', o.order_status,
        'estimated_ship_date', o.estimated_ship_date,
        'actual_ship_date', o.actual_ship_date,
        'shipping_method', o.shipping_method,
        'tracking_number', o.tracking_number,
        'factory_name', f.name, 'order_document', f.order_document,
        'organization_name', org.name,
        'pieces', (select coalesce(sum(oi.quantity), 0) from public.order_items oi where oi.order_id = o.id))
        || case when email_details.contact_id is null or private.contact_opens_order(email_details.contact_id, o.id)
             then jsonb_build_object('can_open', true)
             else jsonb_build_object('can_open', false,
               'items', private.order_email_items(o.id),
               'addons', (select string_agg(a, E'\n') from jsonb_array_elements_text(private.addon_labels(to_jsonb(o.addon_ids))) a)) end
      from public.orders o
      left join public.factories f on f.id = o.factory_id
      left join public.organizations org on org.id = o.organization_id
      where o.id = email_details.order_id)
    else (
      select jsonb_build_object(
        'organization_name', r.organization_name,
        'contact_name', r.contact_name,
        'email', r.email,
        'phone', r.phone,
        'notes', r.notes,
        'pieces', (select coalesce(sum(l.quantity), 0) from public.order_request_lines l where l.request_id = r.id))
      from public.order_requests r
      where r.id = email_details.order_request_id)
  end || jsonb_build_object('first_name', coalesce(
    (select c.first_name from public.contacts c where c.id = email_details.contact_id),
    (select p.first_name from public.profiles p where p.id = email_details.recipient_id)));
$$;

create or replace function private.order_note_email_details(note_id uuid, recipient_id uuid, contact_id uuid)
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_id', o.id,
    'margen_order_id', o.margen_order_id,
    'factory_order_id', o.factory_order_id,
    'factory_name', f.name,
    'body', n.body,
    'written_by', n.author_name,
    'can_open', order_note_email_details.contact_id is null or private.contact_opens_order(order_note_email_details.contact_id, o.id),
    'first_name', coalesce(
      (select c.first_name from public.contacts c where c.id = order_note_email_details.contact_id),
      (select p.first_name from public.profiles p where p.id = order_note_email_details.recipient_id)))
  from public.notes n
  join public.orders o on o.id = n.order_id
  left join public.factories f on f.id = o.factory_id
  where n.id = order_note_email_details.note_id;
$$;
