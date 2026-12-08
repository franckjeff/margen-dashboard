-- Pictures in formatted text (call transcripts, task descriptions). Each picture is a file in Cloudflare R2, named by
-- its id here; the files edge function uploads it and hands out links that expire, only to people this table lets
-- read the row. A picture belongs to one call or one task, and whoever can see that call or task sees its pictures.
-- Adding one takes being allowed to edit the text: calls for Admin and Marketing users, task descriptions for admins.
create table public.files (
  id uuid primary key default gen_random_uuid(),
  call_id uuid references public.calls(id) on delete cascade,
  task_id uuid references public.tasks(id) on delete cascade,
  name text not null check (btrim(name) <> '' and length(name) <= 200),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  uploaded_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint files_one_parent check (num_nonnulls(call_id, task_id) = 1)
);
create index files_call_id_idx on public.files (call_id);
create index files_task_id_idx on public.files (task_id);
create index files_uploaded_by_idx on public.files (uploaded_by);

alter table public.files enable row level security;

-- The rules of the call or task apply: the subqueries only find the ones the user can read.
create policy "People who can see the call or task see its pictures" on public.files
  for select to authenticated
  using (
    (call_id is not null and exists (select 1 from public.calls c where c.id = call_id))
    or (task_id is not null and exists (select 1 from public.tasks t where t.id = task_id))
  );
create policy "People who edit the text add its pictures" on public.files
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (
      (call_id is not null and (select private.is_call_user()) and exists (select 1 from public.calls c where c.id = call_id))
      or (task_id is not null and (select private.is_admin()) and exists (select 1 from public.tasks t where t.id = task_id))
    )
  );
create policy "People who edit the text remove its pictures" on public.files
  for delete to authenticated
  using (
    (call_id is not null and (select private.is_call_user()))
    or (task_id is not null and (select private.is_admin()))
  );

revoke all on public.files from anon;
revoke update on public.files from authenticated;

-- Files removed here (with their call or task, or one by one) are still in R2: the files function deletes them
-- from there, a few at a time, as it's used.
create table private.removed_files (
  id uuid primary key,
  removed_at timestamptz not null default now()
);

create function private.remember_removed_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.removed_files (id) values (old.id) on conflict do nothing;
  return old;
end;
$$;
revoke all on function private.remember_removed_file() from public, anon, authenticated;

create trigger files_remember_removed
  after delete on public.files
  for each row execute function private.remember_removed_file();

-- For the files function only (it runs with the service role): the oldest removed files to delete from R2, then
-- forgetting the ones it deleted.
create function public.take_removed_files(how_many integer)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from private.removed_files order by removed_at limit least(greatest(how_many, 0), 100);
$$;
create function public.forget_removed_files(done uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.removed_files where id = any(done);
$$;
revoke all on function public.take_removed_files(integer) from public, anon, authenticated;
revoke all on function public.forget_removed_files(uuid[]) from public, anon, authenticated;
grant execute on function public.take_removed_files(integer) to service_role;
grant execute on function public.forget_removed_files(uuid[]) to service_role;
