-- Undoes 20261211140000_drop_dashboard_counts: puts dashboard_counts back as it was. Run it before reverting the app
-- commit that removed the Dashboard's counters, which reads it again.
create or replace function public.dashboard_counts()
 returns jsonb
 language plpgsql
 stable
 set search_path to ''
as $function$
begin
  if not (select private.is_admin()) then
    raise exception 'Only admins can see the Dashboard counts.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'orders', (select count(*) from public.orders),
    -- Orders in each status now, leaving out archived ones, as on the Orders page.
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
    ), '{}'::jsonb),
    'new_order_requests', (select count(*) from public.order_requests where status = 'new'),
    -- Must match OPEN_LEAD_STATUSES in src/lib/constants.ts.
    'open_leads', (select count(*) from public.leads where status in ('new', 'contacted', 'qualified')),
    'athletes', (select count(*) from public.athletes),
    'organizations', (select count(*) from public.organizations),
    'contacts', (select count(*) from public.contacts),
    'links', (select count(*) from public.organization_contacts),
    'contacts_without_organization', (
      select count(*) from public.contacts c
      where not exists (select 1 from public.organization_contacts oc where oc.contact_id = c.id)
        and not exists (select 1 from public.factory_contacts fc where fc.contact_id = c.id)
        and not exists (select 1 from public.athletes a where a.contact_id = c.id)
    )
  );
end;
$function$;
revoke all on function public.dashboard_counts() from public, anon;
grant execute on function public.dashboard_counts() to authenticated;
delete from supabase_migrations.schema_migrations where version = '20261211140000';
