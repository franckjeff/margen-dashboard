-- Whoever approved a design version, or asked for changes to it, can edit the comment they left. It's kept twice, on the
-- review and as a note on the task, so both change together. The version says it was edited, and so does the task's
-- history. They can take its pictures off in the same save (p_remove), and the line counting them follows. An email still waiting goes out with the new words; one already sent stays as it was.
alter table public.design_reviews add column note_edited_at timestamptz;

create function public.edit_design_review_note(p_review uuid, p_note text, p_remove uuid[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.design_reviews;
  said text := btrim(regexp_replace(coalesce(p_note, ''), E'\n\\(With \\d+ pictures?\\.\\)\\s*$', ''));
  how_many int;
  prefix text;
begin
  select x.* into r from public.design_reviews x where x.id = p_review for update;
  if r.id is null or not private.sees_design(r.task_id) then
    raise exception 'That comment isn''t there, or isn''t yours to see.' using errcode = '42501';
  end if;
  if r.decided_by is distinct from auth.uid() or r.status not in ('approved', 'changes_requested') or r.note is null then
    raise exception 'Only the person who wrote a comment can edit it.' using errcode = '42501';
  end if;
  if said = '' then raise exception 'A comment can''t be empty.'; end if;

  delete from public.files f where f.design_review_id = r.id and f.id = any (coalesce(p_remove, '{}'));
  select count(*) into how_many from public.files f where f.design_review_id = r.id;
  said := said || case how_many when 0 then '' when 1 then E'\n(With 1 picture.)' else format(E'\n(With %s pictures.)', how_many) end;
  if said = r.note then return; end if;

  update public.design_reviews x set note = said, note_edited_at = now() where x.id = r.id;
  prefix := case r.status when 'approved' then r.version_name || ' approved: ' else 'Changes needed on ' || r.version_name || ': ' end;
  update public.notes n set body = prefix || said
  where n.task_id = r.task_id and n.created_by = r.decided_by and n.created_at = r.decided_at and n.body = prefix || r.note;
  perform private.log_design(r.task_id, 'Comment on ' || r.version_name || ' edited');
end;
$$;
revoke execute on function public.edit_design_review_note(uuid, text, uuid[]) from public, anon;
grant execute on function public.edit_design_review_note(uuid, text, uuid[]) to authenticated;
