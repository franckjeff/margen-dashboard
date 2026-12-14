-- Undo 20261214210000_view_as. Revert the app commit first (it offers View as), then run this.
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('drop trigger if exists read_only_while_viewing_as on public.%I', t);
  end loop;
end;
$$;
drop function if exists public.check_view_as_request();
drop function if exists public.keep_last_sign_in(uuid, timestamptz);
drop function if exists private.refuse_while_viewing_as();
drop function if exists private.viewing_as();
drop table if exists public.view_as_sessions;
delete from supabase_migrations.schema_migrations where version = '20261214210000';
