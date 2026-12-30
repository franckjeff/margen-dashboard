-- Factory Files is one folder, without Job sheet, PI and Artwork folders in it, and a file put there straight in OneDrive
-- can be approved too.

-- The files that can be approved for a step: in the order since it went to its factory, and not deleted since. Factory
-- Files is one folder. A file added as a job sheet or PI, or as artwork, is only that. Any other (put straight in OneDrive,
-- which the onedrive function records when the order opens, or added among the files) may be either: the job sheet or PI
-- until one is approved, then the artwork.
create or replace function private.approvable_files(o public.orders, step text)
returns table (item_id text, name text, added_at timestamptz, added_by text)
language sql stable security definer set search_path = '' as $$
  with accepted as (select a.item_id from public.order_approvals a where a.order_id = o.id and a.step = 'document')
  select distinct on (a.item_id) a.item_id, a.name, a.changed_at, a.changed_by_name from public.order_file_events a
  where a.order_id = o.id and a.action = 'added'
    and case approvable_files.step
          when 'document' then a.part = 'document' or (a.part = 'factory' and not exists (select 1 from accepted))
          when 'artwork' then a.part = 'factory_artwork'
                           or (a.part = 'factory' and exists (select 1 from accepted) and a.item_id not in (select x.item_id from accepted x))
        end
    and a.changed_at >= coalesce(o.sent_to_factory_at, '-infinity')
    and not exists (select 1 from public.order_file_events d
                    where d.order_id = a.order_id and d.item_id = a.item_id and d.action = 'deleted' and d.changed_at >= a.changed_at)
  order by a.item_id, a.changed_at desc;
$$;

-- As before, but for what it says when a file can't be approved.
create or replace function public.approve_order_files(order_id uuid, step text, item_ids text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  wanted text[] := (select array_agg(distinct i) from unnest(approve_order_files.item_ids) i where i is not null);
  approved int;
  document constant boolean := approve_order_files.step = 'document';
begin
  if not private.is_admin() then
    raise exception 'Only MARGEN can approve an order''s files.' using errcode = '42501';
  end if;
  if approve_order_files.step is null or approve_order_files.step not in ('document', 'artwork') or wanted is null then
    raise exception 'Say which files to approve.' using errcode = '23514';
  end if;
  if document and cardinality(wanted) > 1 then
    raise exception 'Approve one job sheet or PI.' using errcode = '23514';
  end if;
  select * into o from public.orders x where x.id = approve_order_files.order_id for update;
  if o.id is null then
    raise exception 'That order no longer exists.';
  end if;
  if o.order_status <> (case when document then 'sent_to_factory' else 'factory_accepted' end) then
    raise exception '%: order % is %.',
      case when document then 'The job sheet or PI is approved once the order is with its factory' else 'The artwork is approved after the job sheet or PI' end,
      o.margen_order_id, private.order_status_label(o.order_status) using errcode = '23514';
  end if;
  delete from public.order_approvals a where a.order_id = o.id and a.step = approve_order_files.step;
  insert into public.order_approvals (order_id, step, item_id, file_name, approved_by, approved_by_name)
  select distinct on (f.item_id) o.id, approve_order_files.step, f.item_id, f.name, auth.uid(), private.profile_name(auth.uid())
  from private.approvable_files(o, approve_order_files.step) f where f.item_id = any (wanted);
  get diagnostics approved = row_count;
  if approved <> cardinality(wanted) then
    raise exception 'A file can''t be approved: it isn''t among order %''s factory files any more, or was there before the order went to this factory.', o.margen_order_id using errcode = '23514';
  end if;
  update public.orders x set order_status = case when document then 'factory_accepted' else 'artwork_approved' end where x.id = o.id;
end;
$$;
