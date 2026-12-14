-- Undoes 20261214160000_organization_people. Revert the app commit first; organizations and people stay.

drop function public.add_organization(text, jsonb, jsonb);
drop function public.add_organization_person(uuid, text, text, text, text);

delete from supabase_migrations.schema_migrations where version = '20261214160000';
