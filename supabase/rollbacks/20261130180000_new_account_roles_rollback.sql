-- Undoes supabase/migrations/20261130180000_new_account_roles.sql: only Admin, Factory and Client
-- accounts again.
--
-- Stops without changing anything while any account still has one of the four roles: give those people
-- another access level on the Users page (or delete their accounts) first. Revert the app commit before running
-- this, then run it as one transaction, MARGEN TEST first. It also forgets the migration, so it can be applied
-- again later.
begin;

do $$
declare
  still text;
begin
  select string_agg(coalesce(email, id::text) || ' (' || role || ')', ', ' order by email) into still
  from public.profiles where role in ('dealer', 'athlete', 'marketing', 'designer');
  if still is not null then
    raise exception 'These accounts are still Dealer, Athlete, Marketing or Designer: %. Change their access level first.', still;
  end if;
end $$;

alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'factory', 'client'));

delete from supabase_migrations.schema_migrations where version = '20261130180000';

commit;
