-- Undoes 20261216130000_item_images. Revert the app commit and redeploy the files function from before it first.
-- Item images are deleted (their rows; their R2 files are queued and removed by the files function).
-- Files already moved into folders stay where they are in R2: their rows keep working only while files.path exists,
-- so run this only before any file has been moved (select count(*) from public.files where old_key is null).
begin;
delete from public.files where item_id is not null;

drop function public.order_entry_items();
create function public.order_entry_items()
returns table (id uuid, item_code text, name text, price_group_id uuid)
language sql stable security definer set search_path = ''
as $$ select i.id, i.item_code, i.name, i.price_group_id from public.items i order by i.name; $$;
revoke all on function public.order_entry_items() from public, anon;
grant execute on function public.order_entry_items() to authenticated;

create or replace function private.remove_abandoned_pictures()
returns integer language sql security definer set search_path = ''
as $$
  with gone as (
    delete from public.files f
    where f.created_at < now() - interval '1 day'
      and not exists (select 1 from public.calls c where c.id = f.call_id and position(f.id::text in coalesce(c.transcript, '')) > 0)
      and not exists (select 1 from public.tasks t where t.id = f.task_id and position(f.id::text in coalesce(t.description, '')) > 0)
    returning 1
  )
  select count(*)::integer from gone;
$$;

drop policy "People who can see the call, task or bug report see its picture, and everyone item images" on public.files;
create policy "People who can see the call, task or bug report see its picture" on public.files for select to authenticated
  using ((call_id is not null and exists (select 1 from public.calls c where c.id = files.call_id))
      or (task_id is not null and exists (select 1 from public.tasks t where t.id = files.task_id))
      or (bug_report_id is not null and exists (select 1 from public.bug_reports b where b.id = files.bug_report_id)));
drop policy "People who edit the text add its pictures, and admins item images" on public.files;
create policy "People who edit the text add its pictures" on public.files for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and (
      (call_id is not null and (select private.is_call_user()) and exists (select 1 from public.calls c where c.id = files.call_id))
      or (task_id is not null and (select private.is_admin()) and exists (select 1 from public.tasks t where t.id = files.task_id))
      or (bug_report_id is not null and exists (select 1 from public.bug_reports b where b.id = files.bug_report_id
            and (b.reported_by = (select auth.uid()) or (select private.is_admin()))))));
drop policy "People who edit the text remove its pictures, and admins item images" on public.files;
create policy "People who edit the text remove its pictures" on public.files for delete to authenticated
  using ((call_id is not null and (select private.is_call_user())) or (task_id is not null and (select private.is_admin()))
      or (bug_report_id is not null and (select private.is_admin())));

drop function public.files_to_move(integer);
drop function public.file_moved(uuid);
drop function public.take_removed_file_keys(integer);
create or replace function public.take_removed_files(how_many integer)
returns setof uuid language sql stable security definer set search_path = ''
as $$ select id from private.removed_files order by removed_at limit least(greatest(how_many, 0), 100); $$;
create or replace function private.remember_removed_file()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin insert into private.removed_files (id) values (old.id) on conflict do nothing; return old; end; $$;
alter table private.removed_files drop column key;

drop trigger files_set_path on public.files;
drop function private.set_file_path();
alter table public.files drop constraint files_one_parent;
alter table public.files add constraint files_one_parent check (num_nonnulls(call_id, task_id, bug_report_id) = 1);
alter table public.files drop column item_id;
alter table public.files drop column old_key;
alter table public.files drop column path;
drop function private.file_path(public.files);

delete from supabase_migrations.schema_migrations where version = '20261216130000';
commit;
