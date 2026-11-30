-- Everything MARGEN keeps about an athlete, from its athletes spreadsheet: date of birth, clubs, sponsors, sizes, what
-- goes on their jersey, where to deliver it and how to reach them, plus their social handle, disciplines and whether
-- they're a current or former MARGEN athlete.
--
-- Who sees it is unchanged: admins, Marketing users, and an Athlete account for its own athlete only. Athletes edit
-- their own details but not their clubs, sponsors or status, which MARGEN sets. Clubs are just names, like sponsors:
-- they aren't linked to organizations.
--
-- To undo: supabase/rollbacks/20261130210000_athlete_details_rollback.sql.

alter table public.athletes
  add column date_of_birth date,
  add column clubs text[] not null default '{}',
  add column sponsors text[] not null default '{}',
  add column top_size text check (top_size in ('XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '2', '4', '6', '8', '10', '12', '14', '16')),
  add column bottom_size text check (length(bottom_size) <= 100),
  add column jersey_name text check (length(jersey_name) <= 100),
  add column jersey_colors text check (length(jersey_colors) <= 300),
  add column delivery_address text check (length(delivery_address) <= 500),
  add column phone text check (length(phone) <= 50),
  add column email text check (length(email) <= 320),
  add column social_handle text check (length(social_handle) <= 100),
  add column disciplines text[] not null default '{}',
  add column status text not null default 'active' check (status in ('active', 'former'));

-- Athletes edit their own details, but their clubs, sponsors and status are MARGEN's to set. Only signed-in users are
-- checked: imports and scripts run by the project's owner have no signed-in user.
create function private.athletes_keep_margen_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not (select private.is_admin()) and not (select private.is_marketing())
     and (new.clubs is distinct from old.clubs or new.sponsors is distinct from old.sponsors or new.status is distinct from old.status) then
    raise exception 'Only MARGEN can change an athlete''s clubs, sponsors or status.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger athletes_keep_margen_fields
before update of clubs, sponsors, status on public.athletes
for each row execute function private.athletes_keep_margen_fields();
