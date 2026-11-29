-- Undoes supabase/migrations/20261129190000_order_lists.sql: removes the order lists' sort and search columns. Revert
-- the app's commit first, since it reads them. Run it as one transaction on the database that has it (MARGEN TEST
-- first); it also forgets the migration, so it can be applied again later.

begin;

drop function public.order_sort_id(public.orders);
drop function public.order_sort_factory_order(public.orders);
drop function public.order_sort_organization(public.orders);
drop function public.order_sort_factory(public.orders);
drop function public.order_sort_status(public.orders);
drop function public.order_sort_production(public.orders);
drop function public.order_search(public.orders);
drop function private.sort_key(text);

delete from supabase_migrations.schema_migrations where version = '20261129190000';

commit;
