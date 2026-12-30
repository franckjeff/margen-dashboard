-- Another copy of the approved job sheet or PI put in OneDrive, such as a corrected one ("Order 1.pdf" beside "Order.pdf",
-- or the same name again), doesn't wait to be approved as artwork. If it really is the artwork, Add artwork says so.
create or replace function private.approvable_files(o public.orders, step text)
returns table (item_id text, name text, added_at timestamptz, added_by text)
language sql stable security definer set search_path = '' as $$
  with accepted as (select a.item_id, regexp_replace(lower(a.file_name), '^.*/|( \d+| ?\(\d+\))?(\.[^./]*)?$', '', 'g') as file_name from public.order_approvals a where a.order_id = o.id and a.step = 'document')
  select distinct on (a.item_id) a.item_id, a.name, a.changed_at, a.changed_by_name from public.order_file_events a
  where a.order_id = o.id and a.action = 'added'
    and case approvable_files.step
          when 'document' then a.part = 'document' or (a.part = 'factory' and not exists (select 1 from accepted))
          when 'artwork' then a.part = 'factory_artwork'
                           or (a.part = 'factory' and exists (select 1 from accepted)
                               and not exists (select 1 from accepted x where x.item_id = a.item_id or x.file_name = regexp_replace(lower(a.name), '^.*/|( \d+| ?\(\d+\))?(\.[^./]*)?$', '', 'g')))
        end
    and a.changed_at >= coalesce(o.sent_to_factory_at, '-infinity')
    and not exists (select 1 from public.order_file_events d
                    where d.order_id = a.order_id and d.item_id = a.item_id and d.action = 'deleted' and d.changed_at >= a.changed_at)
  order by a.item_id, a.changed_at desc;
$$;
