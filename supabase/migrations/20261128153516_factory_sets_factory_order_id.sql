-- Factory users may also set the factory order ID on their own factory's orders, from their Orders list, next to the
-- production status and the shipping details. Everything else stays the admins'.
--
-- To undo it: supabase/rollbacks/20261128153516_factory_sets_factory_order_id_rollback.sql.
create or replace function private.limit_factory_order_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  allowed text[] := array['factory_order_id', 'production_status', 'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number'];
begin
  -- Only factory users are limited; admins and changes from outside the app are not.
  if (select private.my_factory()) is null then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Factories can only change the factory order ID, the production status and the shipping details.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
