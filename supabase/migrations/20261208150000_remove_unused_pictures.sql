-- Pictures no longer in their text are deleted, so R2 keeps no files nobody can see. A picture is in its text when
-- the call's transcript or the task's description holds its id. Deleting the row queues the file for deletion from
-- R2 (see the files migration), which the files function does as it's used.
--
-- When a transcript or description is saved, its pictures that aren't in it any more go straight away. Pictures added
-- in the last hour are left alone then, in case someone else is adding them in an edit not saved yet; the daily
-- cleanup below takes them if they never make it into the text.

create function private.remove_unused_call_pictures()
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

create function private.remove_unused_task_pictures()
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

revoke all on function private.remove_unused_call_pictures() from public, anon, authenticated;
revoke all on function private.remove_unused_task_pictures() from public, anon, authenticated;

create trigger calls_remove_unused_pictures
  after update of transcript on public.calls
  for each row when (new.transcript is distinct from old.transcript)
  execute function private.remove_unused_call_pictures();

create trigger tasks_remove_unused_pictures
  after update of description on public.tasks
  for each row when (new.description is distinct from old.description)
  execute function private.remove_unused_task_pictures();

-- Once a day: pictures more than a day old that aren't in their text, such as ones added in an edit that was
-- cancelled. Returns how many went.
create function private.remove_abandoned_pictures()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.files f
    where f.created_at < now() - interval '1 day'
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
revoke all on function private.remove_abandoned_pictures() from public, anon, authenticated;

select cron.schedule('remove-abandoned-pictures', '30 3 * * *', 'select private.remove_abandoned_pictures()');
