-- Undoes 20261209160000_onedrive_folders.sql. The files stay in OneDrive; only the app forgets where they are.
begin;
alter table public.orders drop column onedrive_path, drop column onedrive_folder_id;
alter table public.organizations drop column onedrive_path;
delete from supabase_migrations.schema_migrations where version = '20261209160000';
commit;
