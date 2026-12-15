-- Undoes 20261215140000_user_presence. Revert the app commit first: the app calls note_presence every minute.
begin;
drop function public.note_presence();
drop table public.user_presence;
delete from supabase_migrations.schema_migrations where version = '20261215140000';
commit;
