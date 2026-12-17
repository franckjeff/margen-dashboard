-- Undoes 20261217170000_bug_report_files: bug reports take pictures only again. Revert the app commit and redeploy
-- the files function from it first. Documents already added to reports are removed (their files in R2 are deleted by
-- the files function's tidy-up).
begin;

delete from public.files
where content_type not in ('image/jpeg', 'image/png', 'image/webp', 'image/gif');

alter table public.files drop constraint files_content_type_check;
alter table public.files add constraint files_content_type_check
  check (content_type = any (array['image/jpeg', 'image/png', 'image/webp', 'image/gif']));

create or replace function private.file_path(f public.files)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
      when f.item_id is not null then 'items/' || f.item_id || '/front-' || f.id
      when f.task_id is not null then 'tasks/' || f.task_id || '/' || f.id
      when f.call_id is not null then 'calls/' || f.call_id || '/' || f.id
      else 'bug-reports/' || f.bug_report_id || '/' || f.id
    end
    || case f.content_type when 'image/jpeg' then '.jpg' when 'image/png' then '.png' when 'image/webp' then '.webp' else '.gif' end;
$$;

delete from supabase_migrations.schema_migrations where version = '20261217170000';
commit;
