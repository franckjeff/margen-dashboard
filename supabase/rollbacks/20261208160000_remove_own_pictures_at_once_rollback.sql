-- Undoes 20261208160000_remove_own_pictures_at_once.sql: every picture under an hour old waits for the daily cleanup
-- again. The app works with either.
begin;
create or replace function private.remove_unused_call_pictures()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.files f
  where f.call_id = new.id
    and f.created_at < now() - interval '1 hour'
    and position(f.id::text in coalesce(new.transcript, '')) = 0;
  return null;
end;
$$;

create or replace function private.remove_unused_task_pictures()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.files f
  where f.task_id = new.id
    and f.created_at < now() - interval '1 hour'
    and position(f.id::text in coalesce(new.description, '')) = 0;
  return null;
end;
$$;
delete from supabase_migrations.schema_migrations where version = '20261208160000';
commit;
