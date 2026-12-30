-- Undoes 20261230090000_design_to_order.sql. The files already copied stay on their orders, and tasks stay linked to them.
begin;
drop function public.record_design_send(uuid, uuid, jsonb);
drop table public.design_sends;
delete from supabase_migrations.schema_migrations where version = '20261230090000';
notify pgrst, 'reload schema';
commit;
