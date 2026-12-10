-- No two organizations with the same name: names are compared without case, spaces or punctuation, so
-- "Lanikai Canoe Club", "LANIKAI CANOE CLUB" and "Lanikai Canoe-Club" can't all be added. The app checks the same
-- (and accents too) while the name is typed, and suggests the existing one; this is the guarantee behind it.
-- Neither project had any such duplicates when this was added.
--
-- To undo: supabase/rollbacks/20261210170000_organization_names_unique_rollback.sql, after reverting the app commit.

create unique index organizations_name_key on public.organizations (lower(regexp_replace(name, '[^[:alnum:]]', '', 'g')));
