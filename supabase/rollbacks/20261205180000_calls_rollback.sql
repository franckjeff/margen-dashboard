-- Rolls back 20261205180000_calls.sql: removes calls, who was on them, and the contact lookup Marketing used for
-- them. Revert the app commit first. Contacts added from a call stay, with their club or factory links.
begin;
drop function public.add_call_contact(uuid, jsonb, text, uuid);
drop function public.call_link_owners();
drop function public.contact_directory();
drop table public.call_contacts;
drop table public.calls;
drop function private.stamp_call_creator();
drop function private.is_call_user();
delete from supabase_migrations.schema_migrations where version = '20261205180000';
commit;
