-- The factory and client Dashboards count the signed-in user's own orders in the database, instead of loading
-- them all. It runs with the caller's rights, so the access rules decide which orders are theirs: a factory
-- user's factory's orders, a client's organization's. The order parts of dashboard_counts, worked out the same way.
create function public.my_order_counts()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'orders', (select count(*) from public.orders),
    -- Orders in each status now, leaving out archived ones, as on the Orders pages.
    'order_statuses', coalesce((
      select jsonb_object_agg(order_status, n)
      from (select order_status, count(*) as n from public.orders where archived_at is null group by order_status) s
    ), '{}'::jsonb),
    -- Orders in production now (not archived) at each production step; 'not_started' when none is set yet.
    'production_statuses', coalesce((
      select jsonb_object_agg(step, n)
      from (
        select coalesce(production_status, 'not_started') as step, count(*) as n
        from public.orders where archived_at is null and order_status = 'in_production' group by 1
      ) s
    ), '{}'::jsonb)
  )
$$;

revoke execute on function public.my_order_counts() from public, anon;
grant execute on function public.my_order_counts() to authenticated;
