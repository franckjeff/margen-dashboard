-- Four more kinds of account: Dealer, Athlete, Marketing and Designer.
--
-- What they may see is still to be decided, so for now they get nothing beyond what every signed-in user has:
-- their own profile, Dashboard layout and scrapbook, and their own bug reports. Every other access rule names
-- admin, factory or client (private.is_admin(), private.my_factory(), private.my_organization()), so these
-- roles match none of them, even with a factory or organization set on their profile.
--
-- To undo: supabase/rollbacks/20261130180000_new_account_roles_rollback.sql.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'factory', 'client', 'dealer', 'athlete', 'marketing', 'designer'));
