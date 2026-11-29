-- Load test, step 1: adds sample orders {{FROM}} to {{TO}} to MARGEN TEST, with their lines and some notes.
-- Run it in batches of up to 10,000 orders (replace {{FROM}} and {{TO}} each time). Never run it on PROD.
--
-- Everything it adds is tagged LOADTEST so cleanup.sql can remove it: orders are LOADTEST-<n>, factories and
-- organizations are named "LOADTEST ...". It uses the items already on TEST and adds no accounts.
-- The triggers run as usual (order history, emails), and the emails they queue are removed in the same
-- transaction, so the email sender never sees them.

begin;

do $$
begin
  -- The PROD-only lead webhook is how PROD is told apart from TEST.
  if exists (select 1 from pg_trigger where tgname = 'OnLeadCreated') then
    raise exception 'This looks like PROD (it has the OnLeadCreated webhook). The load test only runs on MARGEN TEST.';
  end if;
  if not exists (select 1 from public.items) then
    raise exception 'TEST has no items: add a few before running the load test.';
  end if;
end $$;

-- 4 sample factories and 200 sample organizations, added by the first batch.
insert into public.factories (name, country)
select 'LOADTEST Factory ' || n, 'Sample'
from generate_series(1, 4) n
on conflict (name) do nothing;

insert into public.organizations (name)
select 'LOADTEST Organization ' || n
from generate_series(1, 200) n
where not exists (select 1 from public.organizations where name like 'LOADTEST Organization %');

-- The orders: a realistic mix of statuses, spread over the last three years.
--   n % 10 = 0, 1: Received, no factory     2: Accepted        3, 4, 5: In production, at a factory
--            6, 7, 8: Shipped (half archived)                  9: Cancelled
-- Most have an organization; 1 in 20 has only an organization name.
with f as (select array_agg(id order by name) ids from public.factories where name like 'LOADTEST Factory %'),
o as (select array_agg(id order by name) ids from public.organizations where name like 'LOADTEST Organization %'),
s as (select n, n % 10 k from generate_series({{FROM}}, {{TO}}) n)
insert into public.orders (margen_order_id, factory_order_id, organization_id, organization_name, created_at, order_status,
                           production_status, factory_id, estimated_ship_date, actual_ship_date, archived_at)
select
  'LOADTEST-' || n,
  case when k between 3 and 8 then 'LOADTEST-RKU-' || n end,
  case when n % 20 <> 0 then o.ids[1 + n % 200] end,
  case when n % 20 = 0 then 'LOADTEST Walk-in ' || (n % 50) end,
  now() - (n % 1095) * interval '1 day' - (n % 1440) * interval '1 minute',
  case when k in (0, 1) then 'received' when k = 2 then 'accepted' when k between 3 and 5 then 'in_production'
       when k between 6 and 8 then 'shipped' else 'cancelled' end,
  case when k between 3 and 5 then (array[null, 'artwork_in_progress', 'in_printing_queue', 'sewing', 'trimming'])[1 + (n / 10) % 5]
       when k between 6 and 8 then 'shipped' end,
  case when k between 3 and 8 then f.ids[1 + n % 4] end,
  case when k between 3 and 8 then (now() - (n % 1095) * interval '1 day' + interval '30 days')::date end,
  case when k between 6 and 8 then (now() - (n % 1095) * interval '1 day' + interval '28 days')::date end,
  case when k in (6, 7) then least(now(), now() - (n % 1095) * interval '1 day' + interval '40 days') end
from s, f, o;

-- 1 to 5 lines per order, each a different item.
with i as (select array_agg(id order by item_code) ids, count(*)::int c from public.items),
sizes as (select array['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'] a)
insert into public.order_items (order_id, item_id, size, quantity)
select o.id, i.ids[1 + (n + line) % i.c], sizes.a[1 + (n * line) % 7], 1 + (n * line) % 40
from (select id, substr(margen_order_id, 10)::int n from public.orders
      where margen_order_id like 'LOADTEST-%' and substr(margen_order_id, 10) ~ '^\d+$'
        and substr(margen_order_id, 10)::int between {{FROM}} and {{TO}}) o,
     i, sizes, generate_series(1, least(1 + o.n % 5, i.c)) line;

-- A note on 1 order in 5.
insert into public.notes (order_id, body, created_at)
select id, 'LOADTEST note for ' || margen_order_id, created_at + interval '1 hour'
from public.orders
where margen_order_id like 'LOADTEST-%' and substr(margen_order_id, 10) ~ '^\d+$'
  and substr(margen_order_id, 10)::int between {{FROM}} and {{TO}}
  and substr(margen_order_id, 10)::int % 5 = 0;

-- The emails the triggers queued for these orders and notes.
with sample as (select id from public.orders where margen_order_id like 'LOADTEST-%')
delete from public.email_outbox
where order_id in (select id from sample)
   or note_id in (select n.id from public.notes n where n.order_id in (select id from sample));

commit;

-- So the database plans with the new numbers.
analyze public.orders;
analyze public.order_items;
analyze public.notes;
analyze public.order_events;

select (select count(*) from public.orders where margen_order_id like 'LOADTEST-%') as sample_orders,
       (select count(*) from public.orders) as all_orders,
       (select count(*) from public.email_outbox e join public.orders o on o.id = e.order_id where o.margen_order_id like 'LOADTEST-%') as queued_emails_left;
