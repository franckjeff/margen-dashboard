-- Client accounts are now Club accounts: the role is stored as 'club' instead of 'client'.
--
-- Existing Client accounts become Club accounts, keeping their organization and everything they see. Past bug
-- reports and app errors that recorded the role say 'club' too. The functions and rules that named the role, or
-- said "client" in their messages, now say club; what each account can see and do doesn't change.
-- Organizations keep their name: a Club account is still linked to an organization.
--
-- The app (src/lib/roles.ts) and the create-user function must ship with this: until they do, they still say
-- 'client', which the role check below refuses.
--
-- To undo: supabase/rollbacks/20261204150000_club_accounts_rollback.sql.

-- The role itself.
alter table public.profiles drop constraint profiles_role_check;
update public.profiles set role = 'club' where role = 'client';
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'factory', 'club', 'dealer', 'athlete', 'marketing', 'designer'));
-- New accounts start as Club accounts, as they started as Client accounts.
alter table public.profiles alter column role set default 'club';

comment on column public.profiles.disabled_at is
  'When an admin disabled this account; null while it is active. Set only by the manage-user function.';

-- The role as recorded with past bug reports and app errors.
update public.bug_reports set reporter_role = 'club' where reporter_role = 'client';
update public.app_errors set user_role = 'club' where user_role = 'client';

-- A Club user's organization; null for anyone else, and for a disabled account.
create or replace function private.my_organization()
returns uuid
language sql
stable security definer
set search_path = ''
as $$
  select organization_id from public.profiles
  where id = (select auth.uid()) and role = 'club' and disabled_at is null;
$$;

-- Order requests from the Submit an order page: signed-in Club users and admins only.
create or replace function public.submit_order_request(organization_name text, contact_name text, email text, phone text, notes text, file_name text, lines jsonb, website text default null)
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

  insert into public.order_requests (organization_name, contact_name, email, phone, notes, file_name)
  values (
    btrim(organization_name),
    btrim(contact_name),
    clean_email,
    nullif(btrim(phone), ''),
    nullif(btrim(notes), ''),
    nullif(btrim(file_name), '')
  )
  returning id into request;

  insert into public.order_request_lines (request_id, item_id, size, quantity)
  select request, (l->>'item_id')::uuid, l->>'size', sum((l->>'quantity')::integer)
  from jsonb_array_elements(lines) l
  group by (l->>'item_id')::uuid, l->>'size';
end;
$$;

-- Factory and Club users add a contact to their own factory or organization.
create or replace function public.add_my_contact(first_name text, last_name text, email text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  f uuid := private.my_factory();
  o uuid := private.my_organization();
  made uuid;
begin
  if f is null and o is null then
    raise exception 'Only factory and club accounts linked to a factory or organization can add contacts here.' using errcode = '42501';
  end if;
  if coalesce(btrim(first_name), '') = '' or coalesce(btrim(last_name), '') = '' then
    raise exception 'The contact needs a first and last name.';
  end if;
  insert into public.contacts (first_name, last_name, email)
  values (btrim(first_name), btrim(last_name), nullif(lower(btrim(email)), ''))
  returning id into made;
  if f is not null then
    insert into public.factory_contacts (factory_id, contact_id) values (f, made);
  else
    insert into public.organization_contacts (organization_id, contact_id) values (o, made);
  end if;
  return made;
end;
$$;

-- An organization can't be deleted while it has open orders or Club accounts linked to it.
create or replace function private.check_organization_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  open_orders int;
  accounts int;
begin
  select count(*) into open_orders
  from public.orders
  where organization_id = old.id and archived_at is null and order_status <> 'cancelled';
  if open_orders > 0 then
    raise exception '% has % that %n''t cancelled or archived, so it can''t be deleted.',
      old.name,
      case when open_orders = 1 then '1 order' else open_orders || ' orders' end,
      case when open_orders = 1 then 'is' else 'are' end
      using errcode = '23503';
  end if;

  select count(*) into accounts from public.profiles where organization_id = old.id;
  if accounts > 0 then
    raise exception '% has % linked to it. Link % to another organization, or delete %, first.',
      old.name,
      case when accounts = 1 then '1 club account' else accounts || ' club accounts' end,
      case when accounts = 1 then 'it' else 'them' end,
      case when accounts = 1 then 'it' else 'them' end
      using errcode = '23503';
  end if;

  -- The orders left are cancelled or archived: they keep the name. Done here, while the organization still
  -- exists, so the order history records the change from its name.
  update public.orders
  set organization_name = old.name, organization_id = null
  where organization_id = old.id;
  return old;
end;
$$;

-- The rules' names: only the wording changes.
alter policy "Client users read their organization's orders" on public.orders rename to "Club users read their organization's orders";
alter policy "Client users read their organization's order items" on public.order_items rename to "Club users read their organization's order items";
alter policy "Client users read the items on their orders" on public.items rename to "Club users read the items on their orders";
alter policy "Client users read their organization" on public.organizations rename to "Club users read their organization";
alter policy "Client users read their organization's contact links" on public.organization_contacts rename to "Club users read their organization's contact links";
alter policy "Client users choose their organization's default contact" on public.organization_contacts rename to "Club users choose their organization's default contact";
alter policy "Client users unlink their organization's contacts" on public.organization_contacts rename to "Club users unlink their organization's contacts";
alter policy "Factory and client users read their contacts" on public.contacts rename to "Factory and club users read their contacts";
alter policy "Factory and client users change their contacts" on public.contacts rename to "Factory and club users change their contacts";
