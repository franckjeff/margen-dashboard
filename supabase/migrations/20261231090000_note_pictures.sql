-- Pictures in a task's notes, such as a pasted screenshot. They're files of the task, tied to the note they were added
-- with: whoever sees the task sees them, and they go when the note does.

alter table public.files add column note_id uuid references public.notes (id) on delete cascade;
alter table public.files add constraint files_note_on_task check (note_id is null or (task_id is not null and design_review_id is null));
create index files_note_id_idx on public.files (note_id) where note_id is not null;

-- Whoever sees a task can add notes to it, so they can store pictures for one. Until it's tied to a note a picture shows
-- nowhere, and the daily cleanup removes it. This also covers a Marketing reviewer's pictures when asking for changes.
drop policy "Marketing reviewers add pictures to a design in review" on public.files;
create policy "People who see a task store pictures for its notes" on public.files
  for insert to authenticated
  with check (
    task_id is not null
    and note_id is null
    and design_review_id is null
    and content_type like 'image/%'
    and uploaded_by = (select auth.uid())
    and (select private.is_active_user())
    and exists (select 1 from public.tasks t where t.id = files.task_id)
  );

-- Ties pictures the note's author has just stored for the task to the note they've just added, in the order given.
create function private.tie_note_pictures(p_note uuid, p_pictures uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  tied int;
begin
  update public.files f set note_id = n.id, sort_order = array_position(p_pictures, f.id)
  from public.notes n
  where n.id = p_note and n.created_by = auth.uid() and n.created_at = now()
    and f.id = any (p_pictures) and f.task_id = n.task_id and f.uploaded_by = auth.uid()
    and f.content_type like 'image/%' and f.note_id is null and f.design_review_id is null;
  get diagnostics tied = row_count;
  if tied <> cardinality(p_pictures) then raise exception 'A picture is no longer there. Add it again.'; end if;
end;
$$;
revoke execute on function private.tie_note_pictures(uuid, uuid[]) from public, anon;
grant execute on function private.tie_note_pictures(uuid, uuid[]) to authenticated;

-- Adds a note with pictures to a task, all or nothing, as the signed-in user: the access rules decide whether they may.
create function public.add_task_note(p_task uuid, p_body text, p_pictures uuid[])
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  wanted uuid[] := array(select x from unnest(p_pictures) with ordinality u(x, at) where x is not null group by x order by min(at));
  how_many int := cardinality(wanted);
  note uuid;
begin
  if how_many > 5 then raise exception 'At most 5 pictures can be added.'; end if;
  insert into public.notes (task_id, body)
  values (p_task, coalesce(nullif(btrim(p_body), ''), case how_many when 0 then '' when 1 then 'Added a picture.' else format('Added %s pictures.', how_many) end))
  returning id into note;
  if how_many > 0 then perform private.tie_note_pictures(note, wanted); end if;
  return note;
end;
$$;
revoke execute on function public.add_task_note(uuid, text, uuid[]) from public, anon;
grant execute on function public.add_task_note(uuid, text, uuid[]) to authenticated;

-- What an email about a note says: its words, and that it has pictures, which are seen in the app.
create function private.note_text(n public.notes)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select n.body || case when c.pictures = 0 or n.body ~ '^Added (a picture|\d+ pictures)\.$' then ''
                        when c.pictures = 1 then E'\n(With 1 picture.)' else format(E'\n(With %s pictures.)', c.pictures) end
  from (select count(*) as pictures from public.files f where f.note_id = n.id) c;
$$;

-- The two emails that quote a task's note use it. Only those words of the functions change.
do $$
declare
  was text;
begin
  was := pg_get_functiondef('private.task_email_details'::regproc);
  if was not like '%coalesce(n.body, t.description)%' then raise exception 'task_email_details has changed'; end if;
  execute replace(was, 'coalesce(n.body, t.description)', 'coalesce(private.note_text(n), t.description)');
  was := pg_get_functiondef('private.mention_email_details'::regproc);
  if was not like '%''body'', n.body,%' then raise exception 'mention_email_details has changed'; end if;
  execute replace(was, '''body'', n.body,', '''body'', private.note_text(n),');
end $$;

-- The two cleanups of pictures that aren't in a task's description leave a note's alone.
create or replace function private.remove_unused_task_pictures()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.files f
  where f.task_id = new.id
    and f.design_review_id is null
    and f.note_id is null
    and f.content_type like 'image/%'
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
      and f.design_review_id is null
      and f.note_id is null
      and f.content_type like 'image/%'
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
