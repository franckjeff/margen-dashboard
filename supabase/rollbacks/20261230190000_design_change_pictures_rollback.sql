-- Undoes 20261230190000_design_change_pictures. The pictures already added stop showing, and the daily cleanup removes them.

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

create or replace function private.remove_abandoned_pictures()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.files f
    where f.created_at < now() - interval '1 day'
      and (f.call_id is not null or f.task_id is not null)
        and not exists (
        select 1 from public.calls c where c.id = f.call_id and position(f.id::text in coalesce(c.transcript, '')) > 0
      )
      and not exists (
        select 1 from public.tasks t where t.id = f.task_id and position(f.id::text in coalesce(t.description, '')) > 0
      )
    returning 1
  )
  select count(*)::integer from gone;
$$;

drop function public.ask_design_changes(uuid, text, uuid[]);
drop policy "Marketing reviewers add pictures to a design in review" on public.files;
alter table public.files drop column design_review_id;
delete from supabase_migrations.schema_migrations where version = '20261230190000';
