-- Load test, step 3: removes everything seed.sql added to MARGEN TEST, and the order history it made.
-- Safe to run more than once, and on its own after a load test that stopped partway. Never run it on PROD.

begin;

do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'OnLeadCreated') then
    raise exception 'This looks like PROD (it has the OnLeadCreated webhook). The load test only runs on MARGEN TEST.';
  end if;
end $$;

create temporary table sample_orders on commit drop as
select id from public.orders where margen_order_id like 'LOADTEST-%';

-- Their lines, notes and queued emails go with them (on delete cascade).
delete from public.orders where id in (select id from sample_orders);
-- The order history stays when an order is deleted, so it's removed here, with the "deleted" events just added.
delete from public.order_events where order_id in (select id from sample_orders) or margen_order_id like 'LOADTEST-%';
delete from public.organizations where name like 'LOADTEST Organization %';
delete from public.factories where name like 'LOADTEST Factory %';

commit;

analyze public.orders;
analyze public.order_items;
analyze public.notes;
analyze public.order_events;

select (select count(*) from public.orders where margen_order_id like 'LOADTEST-%') as sample_orders_left,
       (select count(*) from public.order_events where margen_order_id like 'LOADTEST-%') as sample_history_left,
       (select count(*) from public.notes where body like 'LOADTEST %') as sample_notes_left,
       (select count(*) from public.organizations where name like 'LOADTEST %') as sample_organizations_left,
       (select count(*) from public.factories where name like 'LOADTEST %') as sample_factories_left,
       (select count(*) from public.orders) as orders_now;
