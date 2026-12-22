-- Orders are no longer put in projects: the link is removed. The order's project column goes (with its index and
-- foreign key), and the order history stops recording project moves. Projects keep their tasks, notes and calls.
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
    'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number', 'archived_at',
    'delivery_name', 'delivery_phone', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city',
    'delivery_state', 'delivery_postal_code', 'delivery_country', 'delivery_note',
    'needed_by', 'race_date', 'race_name'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  if coalesce(old_row -> 'addon_ids', '[]') is distinct from coalesce(new_row -> 'addon_ids', '[]') then
    changes := changes || jsonb_build_object('add_ons', jsonb_build_object(
      'from', private.addon_labels(old_row -> 'addon_ids'), 'to', private.addon_labels(new_row -> 'addon_ids')));
  end if;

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
    (select id from public.profiles where id = auth.uid())
  );
  return null;
end;
$$;

-- Past project moves in order histories go too, so nothing points at a link that no longer exists.
update public.order_events set changes = changes - 'project' where changes ? 'project';
delete from public.order_events where action = 'updated' and changes = '{}'::jsonb;

alter table public.orders drop column project_id;
