-- The order status stored as 'accepted' now reads "Ready for prod" everywhere people see it. The stored value doesn't
-- change, so nothing that checks it does. Production keeps its own Accepted step (the factory has agreed to make it,
-- or the job sheet was approved). This changes:
--   - order_status_label: the order status as people read it, for the messages below;
--   - check_status_flow: its messages about the order status (the rules are the same as before);
--   - the order_list view: searching the order lists for "ready for prod" finds those orders. Same columns as before.
--
-- To undo: supabase/rollbacks/20261210150000_ready_for_prod_rollback.sql, after reverting the app commit.

-- An order status as people read it. Only "accepted" differs from the production step of the same name.
create function private.order_status_label(status text)
 returns text
 language sql
 immutable
 set search_path to ''
as $$
  select case when status = 'accepted' then 'Ready for prod' else private.status_label(status) end
$$;

create or replace function private.check_status_flow()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  steps constant text[] := array['not_started', 'received', 'accepted', 'artwork_in_progress', 'in_printing_queue', 'sewing', 'trimming', 'shipped'];
  old_step int;
  new_step int;
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Only admins add orders: anyone else gets the permission error from the row rules instead.
    if not (select private.is_admin()) then
      return new;
    end if;
    if new.order_status <> 'received' or new.production_status is not null then
      raise exception 'A new order starts as Received, with production Not started.' using errcode = '23514';
    end if;
    if new.factory_id is not null then
      raise exception 'Mark the order Ready for prod before assigning it to a factory.' using errcode = '23514';
    end if;
    if new.archived_at is not null then
      raise exception 'Only Shipped orders can be archived.' using errcode = '23514';
    end if;
    return new;
  end if;

  -- Archiving: only a Shipped order, and an archived order's statuses and factory stay as they are until
  -- it is unarchived. Unarchiving is always allowed.
  if old.archived_at is null and new.archived_at is not null and new.order_status <> 'shipped' then
    raise exception 'Only Shipped orders can be archived.' using errcode = '23514';
  end if;
  if old.archived_at is not null and new.archived_at is not null and (
       new.order_status is distinct from old.order_status
    or new.production_status is distinct from old.production_status
    or new.factory_id is distinct from old.factory_id
  ) then
    raise exception 'Order % is archived: unarchive it before changing its status or factory.', old.margen_order_id using errcode = '23514';
  end if;

  if new.order_status is distinct from old.order_status and not (
       (old.order_status = 'received' and new.order_status = 'accepted')
    or (old.order_status = 'accepted' and new.order_status = 'received')
    or (old.order_status = 'accepted' and new.order_status = 'in_production' and new.factory_id is not null)
    or (old.order_status in ('received', 'accepted', 'in_production') and new.order_status = 'cancelled')
  ) then
    raise exception '%',
      case
        when old.order_status in ('shipped', 'cancelled') then
          format('Order %s is %s: its status can''t change any more.', old.margen_order_id, private.order_status_label(old.order_status))
        when new.order_status = 'in_production' then
          'An order goes In production when it is assigned to a factory.'
        when new.order_status = 'shipped' then
          'An order is marked Shipped when its production is set to Shipped.'
        else
          format('An order can''t go from %s to %s: statuses follow the flow one step at a time.',
            private.order_status_label(old.order_status), private.order_status_label(new.order_status))
      end
      using errcode = '23514';
  end if;

  if new.factory_id is distinct from old.factory_id then
    if new.order_status not in ('accepted', 'in_production') then
      raise exception 'Only a Ready for prod or In production order can be assigned to a factory, moved or taken off it.' using errcode = '23514';
    end if;
    if new.factory_id is null and coalesce(old.production_status, 'not_started') not in ('not_started', 'received', 'accepted') then
      raise exception 'Production has started (%), so the order can''t be taken off its factory; move it to another factory instead.',
        private.status_label(old.production_status) using errcode = '23514';
    end if;
  end if;

  if new.production_status is distinct from old.production_status then
    old_step := array_position(steps, coalesce(old.production_status, 'not_started'));
    new_step := array_position(steps, coalesce(new.production_status, 'not_started'));
    if abs(new_step - old_step) <> 1 then
      raise exception 'Production can''t go from % to %: change it one step at a time.',
        private.status_label(old.production_status), private.status_label(new.production_status) using errcode = '23514';
    end if;
    if not (old.order_status = 'in_production' or (old.order_status = 'shipped' and new_step < old_step)) then
      raise exception 'Production can only change while the order is In production.' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

create or replace view public.order_list with (security_invoker = true) as
select
  o.id,
  o.margen_order_id,
  o.factory_order_id,
  o.organization_id,
  o.created_at,
  o.order_status,
  o.production_status,
  o.factory_id,
  o.estimated_ship_date,
  o.actual_ship_date,
  o.shipping_method,
  o.tracking_number,
  o.archived_at,
  o.organization_name,
  o.pieces,
  o.margen_order_id collate public.natural_sort as sort_id,
  o.factory_order_id collate public.natural_sort as sort_factory_order,
  -- The organization's name, or the one the order kept when its organization was deleted.
  coalesce((select g.name from public.organizations g where g.id = o.organization_id), o.organization_name) collate public.natural_sort as sort_organization,
  (select f.name from public.factories f where f.id = o.factory_id) collate public.natural_sort as sort_factory,
  array_position(array['received', 'accepted', 'in_production', 'shipped', 'cancelled'], o.order_status) as sort_status,
  array_position(array['received', 'accepted', 'artwork_in_progress', 'in_printing_queue', 'sewing', 'trimming', 'shipped'], o.production_status) as sort_production,
  exists (
    select 1
    from public.organization_contacts l
    join public.contacts c on c.id = l.contact_id
    where l.organization_id = o.organization_id and l.is_default and coalesce(c.email, '') <> ''
  ) as order_has_contact_email,
  lower(concat_ws(' ',
    o.margen_order_id,
    o.factory_order_id,
    coalesce((select g.name from public.organizations g where g.id = o.organization_id), o.organization_name),
    (select f.name from public.factories f where f.id = o.factory_id),
    case o.order_status
      when 'received' then 'Received'
      when 'accepted' then 'Ready for prod'
      when 'in_production' then 'In production'
      when 'shipped' then 'Shipped'
      when 'cancelled' then 'Cancelled'
    end,
    case coalesce(o.production_status, '')
      when '' then 'Not started'
      when 'received' then 'Received'
      when 'accepted' then 'Accepted'
      when 'artwork_in_progress' then 'Artwork in progress'
      when 'in_printing_queue' then 'In printing queue'
      when 'sewing' then 'Sewing'
      when 'trimming' then 'Trimming'
      when 'shipped' then 'Shipped'
    end
  )) as search_text,
  o.hi_vis,
  o.heavyweight
from public.orders o;
