-- A factory's orders by status, for its page's Orders by status: counted in the database like the Dashboard's
-- (my_order_counts), so the page doesn't load every order the factory has. Archived orders aren't counted.
-- It runs as the caller, so the row rules apply: admins count the factory's orders, a factory user only its own.
create function public.factory_order_counts(factory uuid)
 returns jsonb
 language sql
 stable
 set search_path to ''
as $$
  select jsonb_build_object(
    'orders', (select count(*) from public.orders where factory_id = factory),
    'order_statuses', coalesce((
      select jsonb_object_agg(order_status, n)
      from (select order_status, count(*) as n from public.orders where factory_id = factory and archived_at is null group by order_status) s
    ), '{}'::jsonb),
    -- Orders in production now (not archived) at each production step; 'not_started' when none is set yet.
    'production_statuses', coalesce((
      select jsonb_object_agg(step, n)
      from (
        select coalesce(production_status, 'not_started') as step, count(*) as n
        from public.orders where factory_id = factory and archived_at is null and order_status = 'in_production' group by 1
      ) s
    ), '{}'::jsonb)
  )
$$;

revoke execute on function public.factory_order_counts(uuid) from public, anon;
grant execute on function public.factory_order_counts(uuid) to authenticated;
