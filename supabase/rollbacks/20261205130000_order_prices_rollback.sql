-- Rolls back 20261205130000_order_prices.sql, losing the saved prices and shipping costs (the order history keeps
-- its entries about them). Revert the app commit first: it reads them. Run it before the prices rollback.
begin;
drop trigger if exists order_request_lines_price on public.order_request_lines;
drop trigger if exists order_requests_keep_price on public.order_requests;
drop table if exists public.order_prices;
drop function if exists public.price_order(uuid);
drop function if exists private.log_order_price_event();
drop function if exists private.touch_order_price();
drop function if exists private.keep_request_price();
drop function if exists private.price_order_requests();
drop function if exists private.price_quote(jsonb, boolean, boolean);
drop function if exists private.quote_lines(jsonb);
alter table public.order_requests drop column if exists quote;
delete from supabase_migrations.schema_migrations where version = '20261205130000';
commit;
