-- Files on bug reports: besides screenshots, a report can carry a document someone needs to share, such as the
-- spreadsheet behind an order: PDF, Excel, CSV, Word or plain text. Only bug reports take documents; tasks, calls and
-- items stay pictures only. They're stored with the report's screenshots, under bug-reports/<report>/<file>.<ext>.

alter table public.files drop constraint files_content_type_check;
alter table public.files add constraint files_content_type_check check (
  content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
  or (bug_report_id is not null and content_type in (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain'))
);

-- Where a file goes in R2: its folder, then its id with the extension for its type.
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
    || case f.content_type
         when 'image/jpeg' then '.jpg'
         when 'image/png' then '.png'
         when 'image/webp' then '.webp'
         when 'image/gif' then '.gif'
         when 'application/pdf' then '.pdf'
         when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then '.xlsx'
         when 'application/vnd.ms-excel' then '.xls'
         when 'text/csv' then '.csv'
         when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then '.docx'
         when 'text/plain' then '.txt'
       end;
$$;
