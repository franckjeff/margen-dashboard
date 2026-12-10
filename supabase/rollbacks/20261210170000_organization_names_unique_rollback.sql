-- Undoes 20261210170000_organization_names_unique.sql: organizations may share a name again.
drop index public.organizations_name_key;
