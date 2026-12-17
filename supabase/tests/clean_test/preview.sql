-- What a clean-up of MARGEN TEST would remove, and what it keeps. Changes nothing.
-- Run it with the Supabase execute_sql tool on MARGEN TEST only. It refuses to run where the PROD-only OnLeadCreated
-- webhook exists.
--
-- Kept: items and prices (styles, catalog_items, items, price_groups, style_tiers, price_tiers, price_extras, price_events), status colours, email
-- settings, and admin accounts. Every other table in the public schema is emptied, so a table added later is cleaned
-- too unless it's added to the keep list here and in clean.sql.
do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'OnLeadCreated') then
    raise exception 'This is MARGEN PROD (it has the OnLeadCreated webhook): the clean-up only runs on MARGEN TEST.';
  end if;
end $$;

with counts as (
  select tablename as tbl,
    (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', tablename), false, true, '')))[1]::text::bigint as rows,
    tablename = any (array['styles', 'catalog_items', 'items', 'price_groups', 'style_tiers', 'price_tiers', 'price_extras', 'price_events', 'status_colors', 'email_settings', 'profiles']) as kept
  from pg_tables
  where schemaname = 'public'
)
select
  (select json_object_agg(tbl, rows order by tbl) from counts where not kept and rows > 0) as removed,
  (select json_object_agg(tbl, rows order by tbl) from counts where kept and tbl <> 'profiles') as kept,
  (select json_agg(json_build_object('email', email, 'role', role) order by role, email) from public.profiles where role <> 'admin') as accounts_removed,
  (select json_agg(email order by email) from public.profiles where role = 'admin') as admins_kept;
