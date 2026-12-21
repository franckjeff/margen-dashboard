-- Admin Automation and Marketing Automation: access levels for accounts that automations sign in with. Each is
-- exactly Admin's or Marketing's access, so it's kept as that role plus a mark, not as a role of its own: every access
-- rule that names admin or marketing then covers it too, now and as the rules change.
alter table public.profiles add column automation boolean not null default false;

alter table public.profiles add constraint profiles_automation_check
  check (not automation or role in ('admin', 'marketing'));

comment on column public.profiles.automation is
  'An automation account: shown as Admin Automation or Marketing Automation, with exactly its role''s access.';

-- Admins change it on the Users page together with the role ("Admins can change roles" lets only admins update).
grant update (automation) on public.profiles to authenticated;
