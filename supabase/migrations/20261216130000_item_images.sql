-- Item front images, and a folder for every file in R2.
--
-- - Each item can have a front image: a files row with item_id. Admins add, replace and remove it; everyone signed in
--   can see it (factories and clubs on their orders, clubs on Submit an order).
-- - Every file now sits in a folder for what it belongs to, then one per record:
--     items/<item>/front-<file>.jpg   tasks/<task>/<file>.png   calls/<call>/<file>.jpg   bug-reports/<report>/<file>.png
--   files.path says where; the database sets it, so nobody chooses it. Files stored before this sit at the top of the
--   bucket under their id (old_key): the files function moves them into their folder, a few at a time, and then
--   clears old_key.
-- - The daily clean-up of abandoned pictures only looks at call and task pictures, the ones kept in their text. It was
--   also deleting bug report screenshots a day after they were added.

alter table public.files add column item_id uuid references public.items(id) on delete cascade;
alter table public.files add column path text;
alter table public.files add column old_key text;
create index files_item_id_idx on public.files (item_id) where item_id is not null;

alter table public.files drop constraint files_one_parent;
alter table public.files add constraint files_one_parent check (num_nonnulls(call_id, task_id, bug_report_id, item_id) = 1);

-- Where a file goes in R2.
create function private.file_path(f public.files)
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

-- The files already stored, still at the top of the bucket.
update public.files f set path = private.file_path(f), old_key = f.id::text;
alter table public.files alter column path set not null;
alter table public.files add constraint files_path_key unique (path);

create function private.set_file_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.path := private.file_path(new);
  new.old_key := null;
  return new;
end;
$$;
create trigger files_set_path before insert on public.files for each row execute function private.set_file_path();

-- Removed files are deleted from R2 by where they are.
alter table private.removed_files add column key text;
update private.removed_files set key = id::text;
alter table private.removed_files alter column key set not null;

create or replace function private.remember_removed_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.removed_files (id, key) values (old.id, coalesce(old.old_key, old.path)) on conflict do nothing;
  return old;
end;
$$;

-- For the files function: removed files to delete, by where they are in R2.
create function public.take_removed_file_keys(how_many integer)
returns table (id uuid, key text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.key from private.removed_files r order by r.removed_at limit least(greatest(how_many, 0), 100);
$$;
revoke all on function public.take_removed_file_keys(integer) from public, anon, authenticated;
grant execute on function public.take_removed_file_keys(integer) to service_role;

-- The files function before this change asks for ids and deletes the file named by its id: give it only those.
create or replace function public.take_removed_files(how_many integer)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id from private.removed_files r where r.key = r.id::text order by r.removed_at limit least(greatest(how_many, 0), 100);
$$;

-- For the files function: files still to move into their folder, and marking them moved.
create function public.files_to_move(how_many integer)
returns table (id uuid, old_key text, path text, content_type text)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.old_key, f.path, f.content_type from public.files f where f.old_key is not null order by f.created_at limit least(greatest(how_many, 0), 50);
$$;
create function public.file_moved(file_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.files set old_key = null where id = file_id;
$$;
revoke all on function public.files_to_move(integer) from public, anon, authenticated;
revoke all on function public.file_moved(uuid) from public, anon, authenticated;
grant execute on function public.files_to_move(integer) to service_role;
grant execute on function public.file_moved(uuid) to service_role;

-- Who sees, adds and removes item images.
drop policy "People who can see the call, task or bug report see its picture" on public.files;
create policy "People who can see the call, task or bug report see its picture, and everyone item images" on public.files
  for select to authenticated
  using (
    (call_id is not null and exists (select 1 from public.calls c where c.id = files.call_id))
    or (task_id is not null and exists (select 1 from public.tasks t where t.id = files.task_id))
    or (bug_report_id is not null and exists (select 1 from public.bug_reports b where b.id = files.bug_report_id))
    or (item_id is not null and (select private.is_active_user()))
  );

drop policy "People who edit the text add its pictures" on public.files;
create policy "People who edit the text add its pictures, and admins item images" on public.files
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (
      (call_id is not null and (select private.is_call_user()) and exists (select 1 from public.calls c where c.id = files.call_id))
      or (task_id is not null and (select private.is_admin()) and exists (select 1 from public.tasks t where t.id = files.task_id))
      or (bug_report_id is not null and exists (
            select 1 from public.bug_reports b
            where b.id = files.bug_report_id and (b.reported_by = (select auth.uid()) or (select private.is_admin()))))
      or (item_id is not null and (select private.is_admin()))
    )
  );

drop policy "People who edit the text remove its pictures" on public.files;
create policy "People who edit the text remove its pictures, and admins item images" on public.files
  for delete to authenticated
  using (
    (call_id is not null and (select private.is_call_user()))
    or (task_id is not null and (select private.is_admin()))
    or (bug_report_id is not null and (select private.is_admin()))
    or (item_id is not null and (select private.is_admin()))
  );

-- The daily clean-up: only call and task pictures live in text, so only those can be abandoned.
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

-- Submit an order also shows each item's front image.
drop function public.order_entry_items();
create function public.order_entry_items()
returns table (id uuid, item_code text, name text, price_group_id uuid, image_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.item_code, i.name, i.price_group_id,
         (select f.id from public.files f where f.item_id = i.id order by f.created_at desc limit 1)
  from public.items i order by i.name;
$$;
revoke all on function public.order_entry_items() from public, anon;
grant execute on function public.order_entry_items() to authenticated;
