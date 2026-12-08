-- Undoes 20261208140000_files.sql. Revert the app commit first, so nothing asks for the table. The pictures already
-- in R2 stay there: empty the bucket in the Cloudflare dashboard if they should go too.
begin;
drop function if exists public.take_removed_files(integer);
drop function if exists public.forget_removed_files(uuid[]);
drop trigger if exists files_remember_removed on public.files;
drop function if exists private.remember_removed_file();
drop table if exists private.removed_files;
drop table if exists public.files;
delete from supabase_migrations.schema_migrations where version = '20261208140000';
commit;
