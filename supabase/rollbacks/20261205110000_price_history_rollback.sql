-- Rolls back 20261205110000_price_history.sql, losing the price history. Revert the app commit first: it reads it.
begin;
drop trigger if exists items_price_audit on public.items;
drop trigger if exists price_groups_audit on public.price_groups;
drop trigger if exists price_tiers_audit on public.price_tiers;
drop trigger if exists price_extras_audit on public.price_extras;
drop table if exists public.price_events;
drop function if exists private.log_price_event();
drop function if exists private.price_changes(jsonb, jsonb, text[]);
delete from supabase_migrations.schema_migrations where version = '20261205110000';
commit;
