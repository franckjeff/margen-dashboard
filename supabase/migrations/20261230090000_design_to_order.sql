-- Sending an approved design to an order.
--
-- Once a design is approved, an admin says which order it's for, or that it isn't for one. The design-files edge
-- function copies the files to the order's OneDrive folder (MARGEN Files/Artwork), then records it here as the admin.

-- What was decided for each approved version. order_id and order_name are both null for "not linked to an order"; an
-- order deleted since leaves its name. files: the copies made, [{id, name}], with the names they have on the order.
create table public.design_sends (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  review_id uuid not null references public.design_reviews (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  order_name text,
  files jsonb not null default '[]' check (jsonb_typeof(files) = 'array'),
  sent_by uuid references public.profiles (id) on delete set null,
  sent_by_name text,
  sent_at timestamptz not null default now(),
  check ((order_name is null) = (jsonb_array_length(files) = 0))
);
create index design_sends_task_id_idx on public.design_sends (task_id, sent_at desc);
create index design_sends_review_id_idx on public.design_sends (review_id);
create index design_sends_order_id_idx on public.design_sends (order_id);
create index design_sends_sent_by_idx on public.design_sends (sent_by);

alter table public.design_sends enable row level security;
revoke all on public.design_sends from anon, authenticated;
grant select on public.design_sends to authenticated;
create policy "Admins read which orders designs went to" on public.design_sends for select to authenticated using ((select private.is_admin()));
create trigger read_only_while_viewing_as before insert or delete or update on public.design_sends
  for each statement execute function private.refuse_while_viewing_as();

-- Records it, and puts the task on the order. p_order null: the design isn't for an order.
create function public.record_design_send(p_review uuid, p_order uuid default null, p_files jsonb default '[]') returns void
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
  perform private.log_design(r.task_id, case when p_order is null then r.version_name || ' isn''t linked to an order'
    else format('%s sent to order %s (%s)', r.version_name, order_name, case how_many when 1 then '1 file' else how_many || ' files' end) end);
end;
$$;
revoke all on function public.record_design_send(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_design_send(uuid, uuid, jsonb) to authenticated;
