-- Undoes 20261211120000_factory_order_counts. Revert the app commit that uses it first.
drop function if exists public.factory_order_counts(uuid);
delete from supabase_migrations.schema_migrations where version = '20261211120000';
