-- Undoes supabase/migrations/20261128153516_factory_sets_factory_order_id.sql: factory users go back to changing only
-- the production status and the shipping details. Run it as one transaction on the database that has it (MARGEN TEST
-- first); it also forgets the migration, so it can be applied again later.

begin;

create or replace function private.limit_factory_order_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  allowed text[] := array['production_status', 'estimated_ship_date', 'actual_ship_date', 'shipping_method', 'tracking_number'];
begin
  -- Only factory users are limited; admins and changes from outside the app are not.
  if (select private.my_factory()) is null then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Factories can only change the production status and the shipping details.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

delete from supabase_migrations.schema_migrations where version = '20261128153516';

commit;
