-- A factory can only set production to Shipped once the order has a shipping method and a tracker. The actual
-- shipping date is filled in with today's date if it's empty. Once shipped, the factory can't empty any of the three.
-- Admins aren't held to this.
--
-- To undo it: supabase/rollbacks/20261130120000_factory_ships_with_details_rollback.sql.
create or replace function private.limit_factory_order_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  allowed text[] := array['factory_order_id', 'production_status', 'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number'];
  shipping boolean;
begin
  -- Only factory users are limited; admins and changes from outside the app are not.
  if (select private.my_factory()) is null then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Factories can only change the factory order ID, the production status and the shipping details.'
      using errcode = '42501';
  end if;

  if new.production_status is distinct from 'shipped' then
    return new;
  end if;
  shipping := old.production_status is distinct from 'shipped';
  if shipping then
    if new.actual_ship_date is null then
      new.actual_ship_date := current_date;
    end if;
    if nullif(trim(new.shipping_method), '') is null or nullif(trim(new.tracking_number), '') is null then
      raise exception 'Add the shipping method and the tracker to order % before marking it Shipped.', old.margen_order_id
        using errcode = '23514';
    end if;
  elsif (new.actual_ship_date is null and old.actual_ship_date is not null)
     or (nullif(trim(new.shipping_method), '') is null and nullif(trim(old.shipping_method), '') is not null)
     or (nullif(trim(new.tracking_number), '') is null and nullif(trim(old.tracking_number), '') is not null) then
    raise exception 'Order % has shipped: its actual shipping date, shipping method and tracker can be changed but not removed.', old.margen_order_id
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.limit_factory_order_changes() from public, anon, authenticated;
