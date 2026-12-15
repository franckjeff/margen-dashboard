-- Undoes 20261215150000_user_messages. Revert the app commit first: every page reads the signed-in person's message.
-- Any messages written are lost.
begin;
drop function public.read_my_message();
drop table public.user_messages;
drop function private.stamp_user_message();
delete from supabase_migrations.schema_migrations where version = '20261215150000';
commit;
