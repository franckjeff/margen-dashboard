-- Undoes supabase/migrations/20261129153000_list_summaries.sql: removes the lists' summary columns. Revert the app's
-- commit first, since it reads them. Run it as one transaction on the database that has it (MARGEN TEST first); it
-- also forgets the migration, so it can be applied again later.

begin;

drop function public.order_pieces(public.orders);
drop function public.order_has_contact_email(public.orders);
drop function public.item_order_count(public.items);
drop function public.item_pieces(public.items);
drop function public.organization_order_count(public.organizations);
drop function public.organization_open_order_count(public.organizations);
drop function public.organization_account_count(public.organizations);
drop function public.factory_order_count(public.factories);
drop function public.factory_open_order_count(public.factories);

delete from supabase_migrations.schema_migrations where version = '20261129153000';

commit;
