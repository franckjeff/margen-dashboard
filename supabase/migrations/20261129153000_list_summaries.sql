-- Summary columns for the lists, worked out by the database so a list loads one row per record instead of
-- every order line, contact link and account behind it.
--
-- Each function takes a table's row, which the API exposes as an extra column of that table (a "computed
-- field"): e.g. orders?select=id,pieces:order_pieces. They run with the caller's rights (security invoker),
-- so the access rules still decide what each one counts: a factory or client user counts only rows they
-- can already read.

-- Orders: pieces ordered, and whether the organization's default contact has an email to send updates to.
create function public.order_pieces(o public.orders) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(quantity), 0) from public.order_items where order_id = o.id
$$;

create function public.order_has_contact_email(o public.orders) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
    from public.organization_contacts l
    join public.contacts c on c.id = l.contact_id
    where l.organization_id = o.organization_id and l.is_default and coalesce(c.email, '') <> ''
  )
$$;

-- Items: how many orders use the item, and how many pieces of it are ordered.
create function public.item_order_count(i public.items) returns bigint
language sql stable set search_path = '' as $$
  select count(distinct order_id) from public.order_items where item_id = i.id
$$;

create function public.item_pieces(i public.items) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(quantity), 0) from public.order_items where item_id = i.id
$$;

-- Organizations: their orders, the ones still open (neither cancelled nor archived), and their client accounts.
-- The open orders and accounts are what organizations_check_delete refuses a delete for.
create function public.organization_order_count(org public.organizations) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.orders where organization_id = org.id
$$;

create function public.organization_open_order_count(org public.organizations) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.orders where organization_id = org.id and archived_at is null and order_status <> 'cancelled'
$$;

create function public.organization_account_count(org public.organizations) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.profiles where organization_id = org.id
$$;

-- Factories: the orders assigned to them, which stop a factory being deleted, and the open ones among them
-- (Received, Accepted or In production, not archived: OPEN_ORDER_STATUSES in the app).
create function public.factory_order_count(f public.factories) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.orders where factory_id = f.id
$$;

create function public.factory_open_order_count(f public.factories) returns bigint
language sql stable set search_path = '' as $$
  select count(*) from public.orders
  where factory_id = f.id and archived_at is null and order_status in ('received', 'accepted', 'in_production')
$$;

-- Only signed-in users read these, as columns; nobody needs them before signing in.
revoke execute on function
  public.order_pieces(public.orders),
  public.order_has_contact_email(public.orders),
  public.item_order_count(public.items),
  public.item_pieces(public.items),
  public.organization_order_count(public.organizations),
  public.organization_open_order_count(public.organizations),
  public.organization_account_count(public.organizations),
  public.factory_order_count(public.factories),
  public.factory_open_order_count(public.factories)
from public, anon;

grant execute on function
  public.order_pieces(public.orders),
  public.order_has_contact_email(public.orders),
  public.item_order_count(public.items),
  public.item_pieces(public.items),
  public.organization_order_count(public.organizations),
  public.organization_open_order_count(public.organizations),
  public.organization_account_count(public.organizations),
  public.factory_order_count(public.factories),
  public.factory_open_order_count(public.factories)
to authenticated;
