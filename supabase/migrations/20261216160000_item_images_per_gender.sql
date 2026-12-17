-- Item images per gender: each gender of an item (Short Sleeve · Men, Short Sleeve · Women) has its own front image,
-- as their pictures differ. Undoes the move of images to the item made by 20261216150000_styles_items_genders.
--
-- - files.item_id: references items (one gender, with its code) again, not catalog_items.
--   An image kept on an item goes to the gender whose id the item took (the migration gave an item the id of its
--   gender with the newest image), else to its first gender (Men, Women, Junior, Unisex); a file whose folder changes
--   is moved by the files function (old_key).
-- - order_entry_items(): each gender gives its own image.

alter table public.files drop constraint files_item_id_fkey;

update public.files f
set item_id = (
  select i.id from public.items i
  where i.catalog_item_id = f.item_id
  order by (i.id = f.item_id) desc,
    case i.gender when 'men' then 1 when 'women' then 2 when 'junior' then 3 else 4 end
  limit 1)
where f.item_id is not null
  and not exists (select 1 from public.items i where i.id = f.item_id);

update public.files f set old_key = coalesce(f.old_key, f.path), path = private.file_path(f)
where f.item_id is not null and f.path <> private.file_path(f);

alter table public.files add constraint files_item_id_fkey
  foreign key (item_id) references public.items(id) on delete cascade;

create or replace function public.order_entry_items()
returns table (
  id uuid, item_code text, name text, price_group_id uuid, image_id uuid,
  catalog_item_id uuid, item_name text, gender text, style_name text, style_position integer, item_position integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.item_code, i.name, i.price_group_id,
         (select f.id from public.files f where f.item_id = i.id order by f.created_at desc limit 1),
         c.id, c.name, i.gender, s.name, s.position, c.position
  from public.items i
  join public.catalog_items c on c.id = i.catalog_item_id
  join public.styles s on s.id = c.style_id
  order by s.position, c.position, c.name,
    case i.gender when 'men' then 1 when 'women' then 2 when 'junior' then 3 else 4 end;
$$;
revoke all on function public.order_entry_items() from public, anon;
grant execute on function public.order_entry_items() to authenticated;
