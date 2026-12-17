-- Undoes 20261216150000_styles_items_genders.sql: no more styles, catalog items or genders. Each code is an item
-- again, with the name it has now (e.g. "Short Sleeve · Men"), and each group is a style named as it is now
-- ("Racer Jerseys · Group 1"). Old styles that were merged stay merged. An item's image goes back to one of its codes.
-- Revert the app commit first: the app reads the new tables.

-- Images back on a code of their item: the one with the same id, or its first code.
alter table public.files drop constraint files_item_id_fkey;
update public.files f set item_id = (
  select i.id from public.items i where i.catalog_item_id = f.item_id order by (i.id = f.item_id) desc, i.item_code limit 1)
where f.item_id is not null;
delete from public.files where item_id is null and call_id is null and task_id is null and bug_report_id is null;
update public.files f set old_key = coalesce(f.old_key, f.path), path = private.file_path(f)
where f.item_id is not null and f.path <> private.file_path(f);
alter table public.files add constraint files_item_id_fkey foreign key (item_id) references public.items(id) on delete cascade;

drop function public.order_entry_items();
create function public.order_entry_items()
returns table (id uuid, item_code text, name text, price_group_id uuid, image_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.item_code, i.name, i.price_group_id,
         (select f.id from public.files f where f.item_id = i.id order by f.created_at desc limit 1)
  from public.items i order by i.name;
$$;
revoke all on function public.order_entry_items() from public, anon;
grant execute on function public.order_entry_items() to authenticated;

-- The quote as before: the minimum per style (group), named as the group.
create or replace function private.price_quote(lines jsonb, hi_vis boolean, heavyweight boolean, design_fee numeric default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  total_pieces integer;
  named integer;
  unpriced integer;
  styles jsonb;
  extras jsonb;
  style_total numeric;
  style_missing boolean;
  extras_total numeric;
begin
  select coalesce(sum(l.quantity), 0), coalesce(sum(l.quantity) filter (where l.custom_name is not null), 0)
  into total_pieces, named
  from private.quote_lines(lines) l;

  select coalesce(sum(l.quantity), 0) into unpriced
  from private.quote_lines(lines) l
  left join public.items i on i.id = l.item_id
  left join public.price_groups g on g.id = i.price_group_id
  where g.id is null;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'group', jsonb_build_object('id', g.id, 'name', g.name, 'min_quantity', g.min_quantity),
      'pieces', s.pieces,
      'tier_from', t.min_quantity,
      'unit_price', t.unit_price,
      'total', round(t.unit_price * s.pieces, 2),
      'below_minimum', s.pieces < g.min_quantity
    ) order by g.position, g.name), '[]'::jsonb),
    sum(round(t.unit_price * s.pieces, 2)),
    bool_or(t.unit_price is null)
  into styles, style_total, style_missing
  from (
    select i.price_group_id, sum(l.quantity) pieces
    from private.quote_lines(lines) l
    join public.items i on i.id = l.item_id
    group by i.price_group_id
  ) s
  join public.price_groups g on g.id = s.price_group_id
  left join lateral (
    select t.min_quantity, t.unit_price
    from public.price_tiers t
    where t.price_group_id = g.id
    order by t.min_quantity <= total_pieces desc,
      case when t.min_quantity <= total_pieces then -t.min_quantity else t.min_quantity end
    limit 1
  ) t on true;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'code', e.code, 'label', e.label, 'pieces', c.pieces, 'unit_price', c.price, 'total', round(c.price * c.pieces, 2), 'per_order', e.per_order
    ) order by c.n), '[]'::jsonb),
    coalesce(sum(round(c.price * c.pieces, 2)), 0)
  into extras, extras_total
  from public.price_extras e
  cross join lateral (
    select
      case e.code when 'hi_vis' then 1 when 'heavyweight' then 2 when 'name_print' then 3 else 4 end n,
      case
        when e.per_order then case when total_pieces > 0 and design_fee is not null then 1 else 0 end
        when e.code = 'hi_vis' then case when coalesce(hi_vis, false) then total_pieces else 0 end
        when e.code = 'heavyweight' then case when coalesce(heavyweight, false) then total_pieces else 0 end
        when e.code = 'name_print' then named
        else 0
      end pieces,
      case when e.code = 'design' then coalesce(design_fee, e.unit_price) else e.unit_price end price
  ) c
  where c.pieces > 0;

  return jsonb_build_object(
    'pieces', total_pieces,
    'styles', styles,
    'extras', extras,
    'unpriced_pieces', unpriced,
    'total', case when unpriced = 0 and not coalesce(style_missing, false) then coalesce(style_total, 0) + extras_total end,
    'options', jsonb_build_object('hi_vis', coalesce(hi_vis, false), 'heavyweight', coalesce(heavyweight, false))
  );
end;
$$;
drop function private.price_group_label(uuid);

-- Items: their style is price history again.
drop trigger catalog_items_price_audit on public.catalog_items;
create trigger items_price_audit after insert or update of price_group_id on public.items
  for each row execute function private.log_price_event();

drop trigger items_fill on public.items;
drop function private.fill_item_from_catalog();
drop function public.catalog_item_order_count(public.catalog_items);
drop function public.catalog_item_pieces(public.catalog_items);
alter table public.items drop column catalog_item_id;
alter table public.items drop column gender;
drop table public.catalog_items;
drop function private.catalog_item_changed();
drop function private.check_catalog_item();

drop trigger price_groups_fill on public.price_groups;
drop function private.fill_price_group();
alter table public.price_groups drop column style_id;
alter table public.price_groups drop column number;
drop table public.styles;
drop function private.style_changed();
drop function private.place_new_style();

create function private.place_new_price_group()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.position := coalesce((select max(g.position) from public.price_groups g), 0) + 1;
  return new;
end;
$$;
revoke all on function private.place_new_price_group() from public, anon, authenticated;
create trigger price_groups_place_new
  before insert on public.price_groups
  for each row execute function private.place_new_price_group();

delete from supabase_migrations.schema_migrations where version = '20261216150000';
