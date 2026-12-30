-- Pictures with "Ask for changes" on a design, such as a client's screenshot. They're files of the task, tied to the
-- review they were added to, so everyone who sees the task sees them.

alter table public.files add column design_review_id uuid references public.design_reviews (id) on delete cascade;
alter table public.files add constraint files_design_review_on_task check (design_review_id is null or task_id is not null);
create index files_design_review_id_idx on public.files (design_review_id) where design_review_id is not null;

-- Admins may already add a task's pictures. A Marketing user reviewing a design may too, while it's in review.
create policy "Marketing reviewers add pictures to a design in review" on public.files
  for insert to authenticated
  with check (
    task_id is not null
    and design_review_id is null
    and uploaded_by = (select auth.uid())
    and (select private.is_marketing())
    and exists (
      select 1 from public.task_designs d
      where d.task_id = files.task_id and d.state = 'in_review' and d.reviewer_id = (select auth.uid())
    )
  );

-- Asks for changes with pictures, which the reviewer has just stored for the task. decide_design_review checks who may.
create function public.ask_design_changes(p_review uuid, p_note text, p_pictures uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted uuid[] := array(select distinct x from unnest(p_pictures) x where x is not null);
  how_many int := cardinality(wanted);
  tied int;
begin
  if how_many > 5 then raise exception 'At most 5 pictures can be added.'; end if;
  if nullif(btrim(p_note), '') is null then raise exception 'Say what needs to change.'; end if;
  perform public.decide_design_review(p_review, 'changes_requested',
    btrim(p_note) || case how_many when 0 then '' when 1 then E'\n(With 1 picture.)' else format(E'\n(With %s pictures.)', how_many) end);
  update public.files f set design_review_id = p_review
  from public.design_reviews r
  where r.id = p_review and f.id = any (wanted) and f.task_id = r.task_id and f.uploaded_by = auth.uid() and f.design_review_id is null;
  get diagnostics tied = row_count;
  if tied <> how_many then raise exception 'A picture is no longer there. Add it again.'; end if;
end;
$$;
revoke execute on function public.ask_design_changes(uuid, text, uuid[]) from public, anon;
grant execute on function public.ask_design_changes(uuid, text, uuid[]) to authenticated;

-- The two cleanups of pictures that aren't in a task's description leave these alone.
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
