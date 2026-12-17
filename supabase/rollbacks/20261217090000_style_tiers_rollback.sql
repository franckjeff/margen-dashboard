-- Undoes 20261217090000_style_tiers: prices go back to being tiered per group, and the minimum is typed again.
-- Every price is kept, at the quantity it starts at today.
begin;
drop trigger style_tiers_changed on public.style_tiers;
drop trigger styles_minimum on public.styles;
drop trigger price_tiers_fill on public.price_tiers;
drop function private.style_tier_changed();
drop function private.style_minimum();
drop function private.fill_price_tier();
alter table public.price_tiers drop constraint price_tiers_price_group_id_style_tier_id_key;
alter table public.price_tiers drop column style_tier_id;
drop table public.style_tiers;
delete from supabase_migrations.schema_migrations where version = '20261217090000';
commit;
