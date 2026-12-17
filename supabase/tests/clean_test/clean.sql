-- Empties MARGEN TEST back to its seed data, in one transaction: if any step fails, nothing is removed.
-- Run it with the Supabase execute_sql tool on MARGEN TEST only. It refuses to run where the PROD-only OnLeadCreated
-- webhook exists.
--
-- Kept: items and prices (styles, catalog_items, items, price_groups, style_tiers, price_tiers, price_extras, price_events), status colours, email
-- settings, and admin accounts. Every other table in the public schema is emptied, so a table added later is cleaned
-- too unless it's added to the keep list here and in preview.sql. Non-admin accounts (factory, club, marketing,
-- athlete) are deleted with their sign-ins. Files outside the database (OneDrive, stored pictures) are not touched.
--
-- How: the rows go with triggers off (session_replication_role = replica), so deleting them doesn't log history,
-- queue emails or check links between tables that are all being emptied anyway. Triggers are back on before the
-- sign-ins are deleted, so the auth tables clean up after themselves. At the end, every link between tables is checked:
-- any row pointing at a row that's gone stops the clean-up and undoes it.
begin;

do $$
begin
  if exists (select 1 from pg_trigger where tgname = 'OnLeadCreated') then
    raise exception 'This is MARGEN PROD (it has the OnLeadCreated webhook): the clean-up only runs on MARGEN TEST.';
  end if;
end $$;

create temp table clean_before (tbl text, rows bigint) on commit drop;
create temp table clean_gone_users (id uuid) on commit drop;

do $$
declare
  keep constant text[] := array['styles', 'catalog_items', 'items', 'price_groups', 'style_tiers', 'price_tiers', 'price_extras', 'price_events', 'status_colors', 'email_settings', 'profiles'];
  t text;
  n bigint;
  orphans bigint;
  fk record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('select count(*) from public.%I', t) into n;
    insert into clean_before values (t, n);
  end loop;

  -- Admins stay, linked to nothing that's about to go.
  update public.profiles set organization_id = null, factory_id = null, athlete_id = null where role = 'admin';
  insert into clean_gone_users select id from public.profiles where role <> 'admin';

  set local session_replication_role = replica;
  for t in select tablename from pg_tables where schemaname = 'public' and not (tablename = any (keep)) loop
    execute format('delete from public.%I', t);
  end loop;
  delete from public.profiles where role <> 'admin';
  set local session_replication_role = origin;

  -- Their sign-ins go too (identities, sessions and the rest follow from auth's own links).
  delete from auth.users where id in (select id from clean_gone_users);

  -- Every link between public tables must still hold.
  for fk in
    select c.conrelid::regclass as child, c.confrelid::regclass as parent, a.attname as col, pa.attname as pcol
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    join pg_namespace n on n.oid = (select relnamespace from pg_class where oid = c.conrelid)
    where c.contype = 'f' and n.nspname = 'public' and array_length(c.conkey, 1) = 1
  loop
    execute format('select count(*) from %s x where x.%I is not null and not exists (select 1 from %s p where p.%I = x.%I)',
      fk.child, fk.col, fk.parent, fk.pcol, fk.col) into orphans;
    if orphans > 0 then
      raise exception 'Clean-up undone: % row(s) of % point at a % that is gone.', orphans, fk.child, fk.parent;
    end if;
  end loop;
end $$;

create temp table clean_after (tbl text, rows bigint) on commit drop;
do $$
declare
  t text;
  n bigint;
begin
  for t in select tablename from pg_tables where schemaname = 'public' order by tablename loop
    execute format('select count(*) from public.%I', t) into n;
    insert into clean_after values (t, n);
  end loop;
end $$;

select
  (select json_object_agg(b.tbl, b.rows - a.rows order by b.tbl) from clean_before b join clean_after a using (tbl) where b.rows <> a.rows) as removed,
  (select json_object_agg(tbl, rows order by tbl) from clean_after where rows > 0) as left_now,
  (select count(*) from clean_gone_users) as accounts_removed;

commit;
