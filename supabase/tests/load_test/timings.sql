-- Load test, step 2: times what the app asks the database for, on MARGEN TEST, after seed.sql.
-- Each query is the SQL equivalent of the app's request (see src/data/queries.ts), run as a signed-in admin, and
-- as a factory user when TEST has one, so the access rules apply just as in the app. Each runs 3 times; the result
-- gives the fastest and slowest run in milliseconds and the rows returned. It changes nothing (rolled back).
-- Times are the database's only: the network and the browser add to them.

begin;

do $$
declare
  admin uuid := (select id from public.profiles where role = 'admin' and disabled_at is null order by created_at limit 1);
  factory_user uuid := (select id from public.profiles where role = 'factory' and factory_id is not null and disabled_at is null order by created_at limit 1);
  -- An order's columns (ORDER_COLUMNS), with the organization and factory names and the computed columns, from
  -- orders ({{ORDERS}}) or, for the order lists, from the order_list view ({{LIST}}).
  orders_cols constant text := $q$
    select o.id, o.margen_order_id, o.factory_order_id, o.order_status, o.production_status, o.organization_id,
           o.organization_name, o.factory_id, o.estimated_ship_date, o.actual_ship_date, o.shipping_method,
           o.tracking_number, o.archived_at, o.created_at,
           (select json_build_object('id', g.id, 'name', g.name) from public.organizations g where g.id = o.organization_id) as organization,
           (select json_build_object('id', f.id, 'name', f.name) from public.factories f where f.id = o.factory_id) as factory,
           o.pieces, public.order_has_contact_email(o) as has_contact_email
    from public.orders o $q$;
  list_cols constant text := replace(replace(orders_cols, 'public.order_has_contact_email(o)', 'o.order_has_contact_email'),
                                     'from public.orders o', 'from public.order_list o');
  open_list constant text := $q$ o.archived_at is null and o.order_status in ('received', 'accepted') $q$;
  production_list constant text := $q$ o.archived_at is null and o.order_status in ('in_production') $q$;
  archived_list constant text := $q$ (o.archived_at is not null or o.order_status = 'cancelled') $q$;
  newest constant text := $q$ o.created_at desc, o.id $q$;
  a_factory uuid := (select id from public.factories where name = 'LOADTEST Factory 1');
  an_organization uuid := (select organization_id from public.orders where organization_id is not null group by 1 order by count(*) desc limit 1);
  an_item uuid := (select item_id from public.order_items group by item_id order by count(*) desc limit 1);
  an_order uuid := (select id from public.orders where margen_order_id like 'LOADTEST-%' order by created_at desc limit 1);
  -- The last order on page 49 of two lists, for page 50 ("Show more" asks for the orders after it).
  archived_key record;
  organization_key record;
  t record;
  uid uuid;
  run int;
  page int;
  got int;
  rows_total int;
  after_last text;
  last_key text[];
  started timestamptz;
  ms numeric;
  fastest numeric;
  slowest numeric;
  results jsonb := '[]';
begin
  if exists (select 1 from pg_trigger where tgname = 'OnLeadCreated') then
    raise exception 'This looks like PROD (it has the OnLeadCreated webhook). The load test only runs on MARGEN TEST.';
  end if;
  if admin is null then
    raise exception 'TEST has no admin account to run the queries as.';
  end if;
  execute 'select o.created_at, o.id from public.order_list o where' || archived_list || 'order by' || newest || 'offset 4899 limit 1' into archived_key;
  execute 'select o.sort_organization, o.created_at, o.id from public.order_list o where' || production_list ||
          'order by o.sort_organization nulls last,' || newest || 'offset 4899 limit 1' into organization_key;

  for t in
    select * from (values
      -- who, what, the SQL ({{LIST}} and {{ORDERS}} are an order's columns, see above), and whether it loads page after page
      ('admin', 'Customs list: first 100, newest first', '{{LIST}} where' || open_list || 'order by' || newest || 'limit 100', false),
      ('admin', 'Customs list: count', 'select count(*) from public.order_list o where' || open_list, false),
      ('admin', 'Production list: sorted by organization', '{{LIST}} where' || production_list || 'order by o.sort_organization nulls last,' || newest || 'limit 100', false),
      ('admin', 'Production list: sorted by organization, page 50', '{{LIST}} where' || production_list ||
        format(' and (o.sort_organization > %1$L or o.sort_organization is null or (o.sort_organization = %1$L and (o.created_at < %2$L or (o.created_at = %2$L and o.id > %3$L)))) ',
               organization_key.sort_organization, organization_key.created_at, organization_key.id) ||
        'order by o.sort_organization nulls last,' || newest || 'limit 100', false),
      ('admin', 'Production list: sorted by order ID', '{{LIST}} where' || production_list || 'order by o.sort_id nulls last,' || newest || 'limit 100', false),
      ('admin', 'Production list: sorted by pieces, most first', '{{LIST}} where' || production_list || 'order by o.pieces desc nulls last,' || newest || 'limit 100', false),
      ('admin', 'Cancelled & Archived: first 100', '{{LIST}} where' || archived_list || 'order by' || newest || 'limit 100', false),
      ('admin', 'Cancelled & Archived: count', 'select count(*) from public.order_list o where' || archived_list, false),
      ('admin', 'Cancelled & Archived: page 50 (Show more 49 times)', '{{LIST}} where' || archived_list ||
        format(' and (o.created_at < %1$L or (o.created_at = %1$L and o.id > %2$L)) ', archived_key.created_at, archived_key.id) ||
        'order by' || newest || 'limit 100', false),
      ('admin', 'Cancelled & Archived: search "123"', '{{LIST}} where' || archived_list || $q$ and o.search_text ilike '%123%' order by $q$ || newest || 'limit 100', false),
      ('admin', 'Cancelled & Archived: search count', 'select count(*) from public.order_list o where' || archived_list || $q$ and o.search_text ilike '%123%' $q$, false),
      ('admin', 'Dashboard: counts', 'select public.dashboard_counts()', false),
      ('admin', 'Dashboard: order counts by status', 'select public.my_order_counts()', false),
      ('admin', 'Dashboard: newest 50 notes', $q$
        select n.*, (select json_build_object('email', p.email) from public.profiles p where p.id = n.created_by) as author,
               (select json_build_object('margen_order_id', x.margen_order_id) from public.orders x where x.id = n.order_id) as "order",
               (select json_build_object('name', g.name) from public.organizations g where g.id = n.organization_id) as organization,
               (select json_build_object('name', f.name) from public.factories f where f.id = n.factory_id) as factory
        from public.notes n
        where not exists (select 1 from public.note_dismissals d where d.note_id = n.id)
        order by n.created_at desc limit 50 $q$, false),
      ('admin', 'Dashboard: notes count', 'select count(*) from public.notes n where not exists (select 1 from public.note_dismissals d where d.note_id = n.id)', false),
      ('admin', 'Reports: count, one factory, last 12 months', format($q$select count(*) from public.orders o where o.factory_id = %L and o.created_at >= now() - interval '1 year'$q$, a_factory), false),
      ('admin', 'Reports: order ID suggestions for "12"', $q$select o.margen_order_id from public.orders o where o.margen_order_id ilike '%12%' order by o.created_at desc limit 20$q$, false),
      ('admin', 'Reports: download every order with its lines', '{{ORDERS_WITH_LINES}} where {{AFTER}} order by' || newest || 'limit 1000', true),
      ('admin', 'Organization page: its orders', format('{{ORDERS}} where o.organization_id = %L order by o.created_at desc', an_organization), false),
      ('admin', 'Item page: every line using the most used item', format($q$
        select l.id, l.order_id, l.item_id, l.size, l.quantity, l.custom_name,
               (select json_build_object('id', x.id, 'margen_order_id', x.margen_order_id, 'created_at', x.created_at) from public.orders x where x.id = l.order_id) as "order"
        from public.order_items l where l.item_id = %L $q$, an_item), false),
      ('admin', 'Order page: the order and its history', format($q$
        select (select json_agg(q) from ({{ORDERS}} where o.id = %1$L) q) as "order",
               (select json_agg(e order by e.changed_at desc) from public.order_events e where e.order_id = %1$L) as history $q$, an_order), false),
      ('admin', 'Items page: every item with its order and piece counts', 'select i.id, i.item_code, i.name, public.item_order_count(i), public.item_pieces(i) from public.items i', false),
      ('admin', 'Factories page: every factory with its order counts', 'select f.id, f.name, public.factory_order_count(f), public.factory_open_order_count(f) from public.factories f', false),
      ('admin', 'Organizations page: every organization''s counts', 'select * from public.organization_counts()', false),
      ('factory', 'Factory: Production list, first 100', '{{LIST}} where' || production_list || 'order by' || newest || 'limit 100', false),
      ('factory', 'Factory: Production list count', 'select count(*) from public.order_list o where' || production_list, false),
      ('factory', 'Factory: Dashboard order counts', 'select public.my_order_counts()', false)
    ) v(who, what, query, paged)
  loop
    uid := case t.who when 'admin' then admin else factory_user end;
    if uid is null then
      results := results || jsonb_build_object('what', t.what, 'note', 'skipped: TEST has no factory user');
      continue;
    end if;
    t.query := replace(replace(replace(t.query, '{{ORDERS_WITH_LINES}}', '{{ORDERS}}'), '{{ORDERS}}', orders_cols), '{{LIST}}', list_cols);
    if t.what like '%with its lines%' then
      -- Reports leave out has_contact_email (ORDER_REPORT_COLUMNS in the app).
      t.query := replace(t.query, ', public.order_has_contact_email(o) as has_contact_email', '');
      t.query := replace(t.query, 'from public.orders o', $q$,
        (select json_agg(json_build_object('size', l.size, 'quantity', l.quantity, 'custom_name', l.custom_name, 'item',
                (select json_build_object('item_code', i.item_code, 'name', i.name) from public.items i where i.id = l.item_id)))
         from public.order_items l where l.order_id = o.id) as lines
        from public.orders o $q$);
    end if;

    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    fastest := null;
    slowest := null;
    for run in 1 .. case when t.paged then 1 else 3 end loop
      started := clock_timestamp();
      rows_total := 0;
      page := 0;
      after_last := 'true';
      loop
        -- json_agg makes the database build every column, as the app's requests do.
        if t.paged then
          -- Like the app's download: each page is the orders after the last one received (loadReportOrders).
          execute format('with p as (%s) select (select coalesce(json_array_length(json_agg(p)), 0) from p),
                            (select array[created_at::text, id::text] from p order by created_at, id desc limit 1)',
                         replace(t.query, '{{AFTER}}', after_last)) into got, last_key;
        else
          execute format('select coalesce(json_array_length(json_agg(q)), 0) from (%s) q', t.query) into got;
        end if;
        rows_total := rows_total + got;
        exit when not t.paged or got < 1000;
        after_last := format('(o.created_at < %1$L or (o.created_at = %1$L and o.id > %2$L))', last_key[1], last_key[2]);
        page := page + 1;
      end loop;
      ms := round(extract(epoch from clock_timestamp() - started) * 1000, 1);
      fastest := least(coalesce(fastest, ms), ms);
      slowest := greatest(coalesce(slowest, ms), ms);
    end loop;
    execute 'reset role';
    results := results || (jsonb_build_object('what', t.what, 'fastest_ms', fastest, 'slowest_ms', slowest, 'rows', rows_total)
                           || case when t.paged then jsonb_build_object('requests', page + 1) else '{}' end);
  end loop;

  perform set_config('loadtest.results', results::text, true);
end $$;

select r ->> 'what' as what, (r ->> 'fastest_ms')::numeric as fastest_ms, (r ->> 'slowest_ms')::numeric as slowest_ms,
       (r ->> 'rows')::int as rows, (r ->> 'requests')::int as requests, r ->> 'note' as note
from jsonb_array_elements(current_setting('loadtest.results')::jsonb) with ordinality as x(r, i)
order by i;

rollback;
