-- Rollback of 20261216160000_item_images_per_gender: images back on the item (catalog_items), one per item, the
-- newest. Run in one transaction; the app commit is reverted first.
alter table public.files drop constraint files_item_id_fkey;
delete from public.files f
using public.items i
where f.item_id = i.id
  and exists (
    select 1 from public.files f2 join public.items i2 on i2.id = f2.item_id
    where i2.catalog_item_id = i.catalog_item_id and (f2.created_at, f2.id) > (f.created_at, f.id));
update public.files f set item_id = i.catalog_item_id from public.items i where i.id = f.item_id;
update public.files f set old_key = coalesce(f.old_key, f.path), path = private.file_path(f)
where f.item_id is not null and f.path <> private.file_path(f);
alter table public.files add constraint files_item_id_fkey
  foreign key (item_id) references public.catalog_items(id) on delete cascade;
create or replace function public.order_entry_items()
returns table (
  id uuid, item_code text, name text, price_group_id uuid, image_id uuid,
  catalog_item_id uuid, item_name text, gender text, style_name text, style_position integer, item_position integer
)
language sql stable security definer set search_path = ''
as $$
  select i.id, i.item_code, i.name, i.price_group_id,
         (select f.id from public.files f where f.item_id = c.id order by f.created_at desc limit 1),
         c.id, c.name, i.gender, s.name, s.position, c.position
  from public.items i
  join public.catalog_items c on c.id = i.catalog_item_id
  join public.styles s on s.id = c.style_id
  order by s.position, c.position, c.name,
    case i.gender when 'men' then 1 when 'women' then 2 when 'junior' then 3 else 4 end;
$$;
revoke all on function public.order_entry_items() from public, anon;
grant execute on function public.order_entry_items() to authenticated;
delete from supabase_migrations.schema_migrations where version = '20261216160000';
