-- Saving a transcript or description now removes your own pictures that aren't in it any more straight away, however
-- new. Other people's pictures still wait an hour, in case they're adding them in an edit not saved yet; the daily
-- cleanup takes those that never make it into the text.

create or replace function private.remove_unused_call_pictures()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.files f
  where f.call_id = new.id
    and (f.uploaded_by = (select auth.uid()) or f.created_at < now() - interval '1 hour')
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
    and (f.uploaded_by = (select auth.uid()) or f.created_at < now() - interval '1 hour')
    and position(f.id::text in coalesce(new.description, '')) = 0;
  return null;
end;
$$;
