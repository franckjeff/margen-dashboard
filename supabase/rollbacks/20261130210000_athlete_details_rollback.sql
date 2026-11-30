-- Undoes supabase/migrations/20261130210000_athlete_details.sql: athletes lose every detail but their name, state and
-- country. That data is lost, so export it first if it's wanted. Revert the app commit first, then
-- run this as one transaction, MARGEN TEST first. It also forgets the migration, so it can be applied again later.
begin;

drop trigger athletes_keep_margen_fields on public.athletes;
drop function private.athletes_keep_margen_fields();
alter table public.athletes
  drop column date_of_birth, drop column clubs, drop column sponsors, drop column top_size, drop column bottom_size, drop column jersey_name,
  drop column jersey_colors, drop column delivery_address, drop column phone, drop column email, drop column social_handle,
  drop column disciplines, drop column status;

delete from supabase_migrations.schema_migrations where version = '20261130210000';

commit;
