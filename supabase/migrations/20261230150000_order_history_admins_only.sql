-- The order a task is about, for admins only.
--
-- A task's history, and the emails about it, named its order to everyone who can see the task, though only admins (and
-- the order's own factory) can open it.

-- History rows only admins read.
alter table public.record_events add column admins_only boolean not null default false;
create policy "Only admins see what's marked for admins" on public.record_events as restrictive for select to authenticated
  using (not admins_only or (select private.is_admin()));

create or replace function private.log_record_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  fields text[];
  long_fields text[];
  old_row jsonb;
  new_row jsonb := to_jsonb(new);
  changes jsonb := '{}'::jsonb;
  f text;
begin
  if tg_table_name = 'tasks' then
    fields := array['title', 'description', 'status', 'due_date', 'assignee_id', 'order_id', 'project_id'];
    long_fields := array['description'];
  elsif tg_table_name = 'leads' then
    fields := array['first_name', 'last_name', 'organization_name', 'email', 'phone', 'state', 'country', 'source', 'status'];
    long_fields := array[]::text[];
  elsif tg_table_name = 'projects' then
    fields := array['name', 'description', 'status', 'due_date', 'owner_id', 'admins_only'];
    long_fields := array['description'];
  else
    fields := array['title', 'description', 'expected', 'status', 'resolution', 'fixed_in'];
    long_fields := array['description', 'expected'];
  end if;

  if tg_op = 'INSERT' then
    changes := jsonb_build_object('status', jsonb_build_object('to', new_row -> 'status'));
  else
    old_row := to_jsonb(old);
    foreach f in array fields loop
      continue when (old_row -> f) is not distinct from (new_row -> f);
      if f = any (long_fields) then
        changes := changes || jsonb_build_object(f, '{}'::jsonb);
      elsif f in ('assignee_id', 'owner_id') then
        changes := changes || jsonb_build_object(replace(f, '_id', ''), jsonb_build_object(
          'from', private.profile_name((old_row ->> f)::uuid),
          'to', private.profile_name((new_row ->> f)::uuid)));
      elsif f = 'order_id' then
        changes := changes || jsonb_build_object('order', jsonb_build_object(
          'from', (select o.margen_order_id from public.orders o where o.id = (old_row ->> f)::uuid),
          'to', (select o.margen_order_id from public.orders o where o.id = (new_row ->> f)::uuid)));
      elsif f = 'project_id' then
        changes := changes || jsonb_build_object('project', jsonb_build_object(
          'from', (select p.name from public.projects p where p.id = (old_row ->> f)::uuid),
          'to', (select p.name from public.projects p where p.id = (new_row ->> f)::uuid)));
      else
        changes := changes || jsonb_build_object(f, jsonb_build_object('from', old_row -> f, 'to', new_row -> f));
      end if;
    end loop;
    -- Which order a task is about goes in a row of its own, for admins only.
    if changes ? 'order' then
      insert into public.record_events (task_id, action, changes, changed_by, admins_only)
      values (new.id, 'updated', jsonb_build_object('order', changes -> 'order'), (select id from public.profiles where id = (select auth.uid())), true);
      changes := changes - 'order';
    end if;
    if changes = '{}'::jsonb then
      return null;
    end if;
  end if;

  insert into public.record_events (lead_id, task_id, bug_report_id, project_id, action, changes, changed_by)
  values (
    case when tg_table_name = 'leads' then new.id end,
    case when tg_table_name = 'tasks' then new.id end,
    case when tg_table_name = 'bug_reports' then new.id end,
    case when tg_table_name = 'projects' then new.id end,
    case when tg_op = 'INSERT' then 'created' else 'updated' end,
    changes,
    -- Null when the change came from outside the app (the website's lead form, the SQL editor).
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$$;

create or replace function public.record_design_send(p_review uuid, p_order uuid default null, p_files jsonb default '[]') returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.design_reviews;
  order_name text;
  how_many int := jsonb_array_length(p_files);
begin
  if private.my_role() is distinct from 'admin' or private.is_automation(auth.uid()) then
    raise exception 'Only admins can send a design to an order.' using errcode = '42501';
  end if;
  select x.* into r from public.design_reviews x join public.task_designs d on d.task_id = x.task_id
  where x.id = p_review and x.status = 'approved' and d.state = 'approved';
  if r.id is null then raise exception 'This design isn''t approved any more. Look at the task again.' using errcode = 'P0002'; end if;
  if p_order is null then
    if how_many > 0 then raise exception 'Say which order.'; end if;
  else
    if how_many = 0 then raise exception 'Say which files.'; end if;
    select o.margen_order_id into order_name from public.orders o
    where o.id = p_order and o.archived_at is null and o.order_status not in ('shipped', 'cancelled');
    if order_name is null then raise exception 'That order isn''t open any more.' using errcode = 'P0002'; end if;
    update public.tasks t set order_id = p_order where t.id = r.task_id and t.order_id is distinct from p_order;
  end if;
  insert into public.design_sends (task_id, review_id, order_id, order_name, files, sent_by, sent_by_name)
  values (r.task_id, r.id, p_order, order_name, p_files, auth.uid(), private.profile_name(auth.uid()));
  -- For admins only, like the task's order.
  insert into public.record_events (task_id, action, changes, changed_by, admins_only)
  values (r.task_id, 'updated', jsonb_build_object('design', jsonb_build_object('to', case when p_order is null then r.version_name || ' isn''t linked to an order'
    else format('%s sent to order %s (%s)', r.version_name, order_name, case how_many when 1 then '1 file' else how_many || ' files' end) end)), auth.uid(), true);
end;
$$;

create or replace function private.task_email_details(task_id uuid, recipient_id uuid, note_id uuid default null::uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'task_id', t.id,
    'task_number', t.number,
    'task_title', t.title,
    'body', coalesce(n.body, t.description),
    'due_date', t.due_date,
    'margen_order_id', o.margen_order_id,
    'project_name', pr.name,
    'written_by', coalesce(n.author_name, t.created_by_name),
    'assignee_name', (select coalesce(nullif(btrim(coalesce(a.first_name, '') || ' ' || coalesce(a.last_name, '')), ''), a.email)
                      from public.profiles a where a.id = t.assignee_id),
    'for_assignee', task_email_details.recipient_id is not distinct from t.assignee_id
                    and task_email_details.recipient_id is distinct from t.created_by,
    'first_name', (select p.first_name from public.profiles p where p.id = task_email_details.recipient_id),
    'design_version', r.version_name,
    'design_files', (select string_agg(f ->> 'name', E'\n' order by f ->> 'name') from jsonb_array_elements(r.files) f),
    'design_message', r.message,
    'design_note', r.note,
    'sent_by', r.sent_by_name,
    'decided_by', r.decided_by_name)
  from public.tasks t
  left join public.orders o on o.id = t.order_id
    -- Named only to people who can open the order: admins, and its factory's users.
    and exists (select 1 from public.profiles p where p.id = task_email_details.recipient_id
                and (p.role = 'admin' or (p.role = 'factory' and p.factory_id = o.factory_id)))
  left join public.projects pr on pr.id = t.project_id
  left join public.notes n on n.id = task_email_details.note_id
  left join lateral (select x.* from public.design_reviews x where x.task_id = t.id order by x.sent_at desc limit 1) r on true
  where t.id = task_email_details.task_id;
$function$;

-- What's already recorded: the order moves out of any row that holds other changes too, then those rows are marked.
insert into public.record_events (task_id, action, changes, changed_by, changed_at, admins_only)
select e.task_id, e.action, jsonb_build_object('order', e.changes -> 'order'), e.changed_by, e.changed_at, true
from public.record_events e where e.task_id is not null and e.changes ? 'order' and e.changes - 'order' <> '{}';
update public.record_events e set changes = e.changes - 'order'
where e.task_id is not null and not e.admins_only and e.changes ? 'order' and e.changes - 'order' <> '{}';
update public.record_events e set admins_only = true
where e.task_id is not null and not e.admins_only
  and (e.changes ? 'order' or e.changes -> 'design' ->> 'to' ~ ' sent to order .+ \(\d+ files?\)$' or e.changes -> 'design' ->> 'to' like '% isn''t linked to an order');
