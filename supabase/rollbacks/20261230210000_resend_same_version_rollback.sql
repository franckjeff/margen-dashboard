-- Undoes 20261230210000_resend_same_version: a reviewed version can't be sent again. Redeploy design-files and
-- send-emails from the commit before it too.

create or replace function public.send_design_review(p_user uuid, p_task uuid, p_folder text, p_version text, p_files jsonb, p_message text, p_reviewer uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  d public.task_designs;
  reviewer uuid;
  review_id uuid;
  new_note uuid;
  reviewer_called text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  select * into t from public.tasks x where x.id = p_task for update;
  select * into d from public.task_designs x where x.task_id = p_task for update;
  if t.id is null or private.my_role() is distinct from 'designer' or d.designer_id is distinct from p_user or not private.is_design_task(p_task) then
    raise exception 'Only the task''s Designer can send it for review.' using errcode = '42501';
  end if;
  if d.state = 'in_review' then raise exception 'This design is already in review.'; end if;
  if t.status = 'done' then raise exception 'This task is done. Ask MARGEN to reopen it.'; end if;
  if d.folder_id is null or not exists (select 1 from public.design_locations l where l.id = d.location_id and l.removed_at is null and l.designer_id = p_user) then
    raise exception 'This task needs a folder first.';
  end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) = 0 then
    raise exception 'Add your design to % first.', p_version;
  end if;
  if exists (select 1 from public.design_reviews r where r.version_folder_id = p_folder and r.status <> 'withdrawn') then
    raise exception '% has already been reviewed. Make a new version for your changes.', p_version;
  end if;
  reviewer := private.design_reviewer(p_task);
  if reviewer is null then
    select p.id into reviewer from public.profiles p where p.id = p_reviewer and p.role = 'admin' and p.disabled_at is null and not p.automation;
    if reviewer is null then raise exception 'Choose an admin to review it.'; end if;
  end if;
  reviewer_called := private.profile_name(reviewer);

  perform set_config('margen.design_step', 'review', true);
  insert into public.design_reviews (task_id, version_folder_id, version_name, files, message, sent_by, sent_by_name, reviewer_id, reviewer_name)
  values (p_task, p_folder, p_version, p_files, nullif(btrim(p_message), ''), p_user, private.profile_name(p_user), reviewer, reviewer_called)
  returning id into review_id;
  insert into public.notes (task_id, body, created_by)
  values (p_task, format('@%s Please review %s:%s%s', reviewer_called, p_version,
            (select string_agg(E'\n- ' || (f ->> 'name'), '' order by f ->> 'name') from jsonb_array_elements(p_files) f),
            coalesce(E'\n\n' || nullif(btrim(p_message), ''), '')), p_user)
  returning id into new_note;
  insert into public.note_mentions (note_id, user_id, mentioned_name) values (new_note, reviewer, reviewer_called) on conflict do nothing;
  update public.task_designs x set state = 'in_review', reviewer_id = reviewer, reviewer_name = reviewer_called, updated_at = now() where x.task_id = p_task;
  update public.tasks x set assignee_id = reviewer, status = 'todo' where x.id = p_task;
  perform private.log_design(p_task, format('%s sent for review to %s', p_version, reviewer_called));
  perform private.queue_design_email('design_review', p_task, reviewer, new_note);
  perform set_config('margen.design_step', '', true);
  return review_id;
end;
$$;

delete from supabase_migrations.schema_migrations where version = '20261230210000';
