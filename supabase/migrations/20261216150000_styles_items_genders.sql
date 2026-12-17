-- A catalog of styles, items and genders (asked for in the "Pricing Structure" bug report):
--
--   STYLE  Racer Jerseys                    the minimum quantity is the style's
--     Group 1  (a price per quantity tier)  every item in a group costs the same, whatever its gender
--       ITEM  Tank          Men             MEN-TK
--       ITEM  Racerback     Women           WM-RB
--     Group 2
--       ITEM  Short Sleeve  Men/Women/Junior  MEN-SS, WM-SS, JR-SS
--
-- - styles: new. A name, its place in the lists, and the minimum quantity per order.
-- - price_groups: now the numbered groups of a style (style_id, number). Their name ("Racer Jerseys · Group 1"),
--   position and minimum are kept from their style by a trigger, so the quotes and price history read them as before.
-- - catalog_items: new. What admins call an item: a name, its style and price group, its front image (files.item_id
--   now points here) and its genders.
-- - items: each row is now one item in one gender, with its own code (what order lines, requests, spreadsheets and job
--   sheets use, as before). catalog_item_id and gender say which; its name ("Short Sleeve · Women") and price group are
--   kept from its item by a trigger.
-- - Today's prices become: one group per old style, inside the style it belongs to (Racer Jerseys, Hats, Boardshorts,
--   Cottons, Polo Shirts, Jackets, or its own); old styles of one new style with the same prices become one group.
--   Items that differ only by gender (Men's / Women's / Junior Short Sleeve) become one item with those genders.
-- - The minimum on a quote is checked per style (all its groups together).
--
-- To undo: supabase/rollbacks/20261216150000_styles_items_genders_rollback.sql.

-- Styles ----------------------------------------------------------------------------------------------------------------

create table public.styles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name = btrim(name) and name <> ''),
  position integer not null default 0,
  min_quantity integer not null default 11 check (min_quantity between 1 and 99999),
  created_at timestamptz not null default now()
);
alter table public.styles enable row level security;
create policy "Admins have full access to styles" on public.styles
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Signed-in users read styles" on public.styles
  for select to authenticated using ((select private.is_active_user()));
revoke all on public.styles from anon;
create trigger read_only_while_viewing_as before insert or update or delete on public.styles
  for each statement execute function private.refuse_while_viewing_as();

-- A new style goes after the others.
create function private.place_new_style()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.position = 0 then
    new.position := coalesce((select max(s.position) from public.styles s), 0) + 1;
  end if;
  return new;
end;
$$;
revoke all on function private.place_new_style() from public, anon, authenticated;
create trigger styles_place_new before insert on public.styles for each row execute function private.place_new_style();

-- Which new style each old style (price group) belongs to, and its prices, to find the ones to merge.
create temporary table style_map on commit drop as
select g.id group_id, g.position, g.min_quantity,
  case
    when g.name ~* '^(tank|sleeveless|racerback|racer ?jerseys?|short sleeves?|long sleeves?|hoodies?)$' then 'Racer Jerseys'
    when g.name ~* 'boardshort' then 'Boardshorts'
    when g.name ~* 'cotton|fleece|terry' then 'Cottons'
    when g.name ~* '\mhats?\M' then 'Hats'
    when g.name ~* 'jacket|parka|drift' then 'Jackets'
    when g.name ~* 'polo' then 'Polo Shirts'
    else g.name
  end style_name,
  (select string_agg(t.min_quantity || ':' || t.unit_price, ',' order by t.min_quantity)
   from public.price_tiers t where t.price_group_id = g.id) prices,
  null::uuid keep_id
from public.price_groups g;

insert into public.styles (name, position, min_quantity)
values ('Racer Jerseys', 1, 11), ('Hats', 2, 11), ('Boardshorts', 3, 11), ('Cottons', 4, 11), ('Polo Shirts', 5, 11),
  ('Jackets', 6, 11);
insert into public.styles (name, position, min_quantity)
select m.style_name, 100 + min(m.position), min(m.min_quantity)
from style_map m
where not exists (select 1 from public.styles s where s.name = m.style_name)
group by m.style_name;
-- Its minimum: the lowest of its old styles'.
update public.styles s set min_quantity = x.min_quantity
from (select style_name, min(min_quantity) min_quantity from style_map group by style_name) x
where x.style_name = s.name;

-- Groups ----------------------------------------------------------------------------------------------------------------

-- Old styles of one new style with the same prices (and some prices) become one group: the first one's.
update style_map m set keep_id = coalesce(
  (select k.group_id from style_map k where k.style_name = m.style_name and k.prices = m.prices
   order by k.position, k.group_id limit 1),
  m.group_id);
update public.items i set price_group_id = m.keep_id
from style_map m where i.price_group_id = m.group_id and m.keep_id <> m.group_id;
delete from public.price_groups g using style_map m where g.id = m.group_id and m.keep_id <> m.group_id;

drop trigger price_groups_place_new on public.price_groups;
drop function private.place_new_price_group();

alter table public.price_groups add column style_id uuid references public.styles(id) on delete cascade;
alter table public.price_groups add column number integer check (number between 1 and 999);
update public.price_groups g set style_id = s.id
from style_map m join public.styles s on s.name = m.style_name
where m.group_id = g.id;
update public.price_groups g set number = n.number
from (select id, row_number() over (partition by style_id order by position, name) number from public.price_groups) n
where n.id = g.id;
alter table public.price_groups alter column style_id set not null;
alter table public.price_groups alter column number set not null;
alter table public.price_groups add constraint price_groups_style_number_key unique (style_id, number);

-- A group's name, place and minimum come from its style; a new group takes the next number.
create function private.fill_price_group()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  s public.styles;
begin
  if new.number is null then
    new.number := coalesce((select max(g.number) from public.price_groups g where g.style_id = new.style_id), 0) + 1;
  end if;
  select * into s from public.styles where id = new.style_id;
  new.name := s.name || ' · Group ' || new.number;
  new.position := s.position * 1000 + new.number;
  new.min_quantity := s.min_quantity;
  return new;
end;
$$;
revoke all on function private.fill_price_group() from public, anon, authenticated;
create trigger price_groups_fill before insert or update on public.price_groups
  for each row execute function private.fill_price_group();
update public.price_groups set number = number;

create function private.style_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.price_groups g set number = g.number where g.style_id = new.id;
  return new;
end;
$$;
revoke all on function private.style_changed() from public, anon, authenticated;
create trigger styles_changed after update of name, position, min_quantity on public.styles
  for each row execute function private.style_changed();

-- Items -----------------------------------------------------------------------------------------------------------------

create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and name <> ''),
  style_id uuid not null references public.styles(id) on delete restrict,
  price_group_id uuid references public.price_groups(id) on delete set null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (style_id, name)
);
create index catalog_items_price_group_id_idx on public.catalog_items (price_group_id);
alter table public.catalog_items enable row level security;
create policy "Admins have full access to catalog items" on public.catalog_items
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Signed-in users read catalog items" on public.catalog_items
  for select to authenticated using ((select private.is_active_user()));
revoke all on public.catalog_items from anon;
create trigger read_only_while_viewing_as before insert or update or delete on public.catalog_items
  for each statement execute function private.refuse_while_viewing_as();

-- An item's price group must be one of its style's.
create function private.check_catalog_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.price_group_id is not null
    and not exists (select 1 from public.price_groups g where g.id = new.price_group_id and g.style_id = new.style_id) then
    raise exception 'The price group must be one of the item''s style.';
  end if;
  if tg_op = 'INSERT' and new.position = 0 then
    new.position := coalesce((select max(c.position) from public.catalog_items c where c.style_id = new.style_id), 0) + 1;
  end if;
  return new;
end;
$$;
revoke all on function private.check_catalog_item() from public, anon, authenticated;
create trigger catalog_items_check before insert or update on public.catalog_items
  for each row execute function private.check_catalog_item();

alter table public.items add column catalog_item_id uuid references public.catalog_items(id) on delete cascade;
alter table public.items add column gender text check (gender in ('men', 'women', 'junior', 'unisex'));

-- Each item's gender, from its name or code, and its name without it.
create temporary table variant_map on commit drop as
select i.id, i.item_code, i.price_group_id,
  coalesce(s.name, 'Other') style_name,
  case
    when i.name ~* '^\s*(women''?s|womens|wmn)\M' or i.item_code ~* '^(wm|wmn)[-_]' then 'women'
    when i.name ~* '^\s*(men''?s|mens|men)\M' or i.item_code ~* '^men[-_]' then 'men'
    when i.name ~* '^\s*(junior|jr)\M' or i.item_code ~* '^jr[-_]' then 'junior'
    else 'unisex'
  end gender,
  btrim(regexp_replace(i.name, '^\s*(women''?s|womens|wmn|men''?s|mens|men|junior|jr)\s+', '', 'i')) base,
  (select f.created_at from public.files f where f.item_id = i.id order by f.created_at desc limit 1) image_at,
  null::uuid catalog_id
from public.items i
left join public.price_groups g on g.id = i.price_group_id
left join public.styles s on s.id = g.style_id;

insert into public.styles (name, position)
select 'Other', 999 where exists (select 1 from variant_map where style_name = 'Other')
on conflict (name) do nothing;

-- Two items with the same name and gender stay apart: the second gets its code in its name.
update variant_map v set base = v.base || ' ' || v.item_code
from (select id, row_number() over (partition by style_name, lower(base), gender order by item_code) n from variant_map) d
where d.id = v.id and d.n > 1;

-- Each new item takes the id of the one of its genders with the newest image (or the first by code), so its image
-- stays where it is in storage.
update variant_map v set catalog_id = k.id
from (
  select distinct on (style_name, lower(base)) style_name, lower(base) b, id
  from variant_map
  order by style_name, lower(base), image_at desc nulls last, item_code
) k
where k.style_name = v.style_name and k.b = lower(v.base);

insert into public.catalog_items (id, name, style_id, price_group_id)
select k.catalog_id, k.base, s.id, k.price_group_id
from (
  select distinct on (catalog_id) catalog_id, base, style_name, price_group_id
  from variant_map
  order by catalog_id, (id = catalog_id) desc, item_code
) k
join public.styles s on s.name = k.style_name;

-- Places within a style: by the old style's place, then name.
update public.catalog_items c set position = n.position
from (
  select c2.id, row_number() over (partition by c2.style_id order by g.number nulls last, c2.name) position
  from public.catalog_items c2 left join public.price_groups g on g.id = c2.price_group_id
) n
where n.id = c.id;

-- A gender's name and price group come from its item.
create function private.fill_item_from_catalog()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.catalog_items;
begin
  select * into c from public.catalog_items where id = new.catalog_item_id;
  if c.id is null then
    raise exception 'Choose the item.';
  end if;
  new.name := c.name || case new.gender when 'unisex' then '' else ' · ' || initcap(new.gender) end;
  new.price_group_id := c.price_group_id;
  return new;
end;
$$;
revoke all on function private.fill_item_from_catalog() from public, anon, authenticated;

update public.items i set catalog_item_id = v.catalog_id, gender = v.gender from variant_map v where v.id = i.id;
alter table public.items alter column catalog_item_id set not null;
alter table public.items alter column gender set not null;
alter table public.items add constraint items_catalog_item_gender_key unique (catalog_item_id, gender);
create index items_catalog_item_id_idx on public.items (catalog_item_id);

create trigger items_fill before insert or update on public.items
  for each row execute function private.fill_item_from_catalog();
update public.items set gender = gender;

create function private.catalog_item_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.items i set gender = i.gender where i.catalog_item_id = new.id;
  return new;
end;
$$;
revoke all on function private.catalog_item_changed() from public, anon, authenticated;
create trigger catalog_items_changed after update of name, price_group_id on public.catalog_items
  for each row execute function private.catalog_item_changed();

-- Price history: an item's price group is logged on the item, no longer on each of its genders.
drop trigger items_price_audit on public.items;
create trigger catalog_items_price_audit after insert or update of price_group_id on public.catalog_items
  for each row execute function private.log_price_event();

-- Images: one front image per item (not per gender), kept where it was in storage.
alter table public.files drop constraint files_item_id_fkey;
delete from public.files f
using public.items i
where f.item_id = i.id
  and exists (
    select 1 from public.files f2 join public.items i2 on i2.id = f2.item_id
    where i2.catalog_item_id = i.catalog_item_id and (f2.created_at, f2.id) > (f.created_at, f.id));
update public.files f set item_id = i.catalog_item_id from public.items i where i.id = f.item_id;
-- A file whose folder changes is moved by the files function (old_key), like the files stored before folders.
update public.files f set old_key = coalesce(f.old_key, f.path), path = private.file_path(f)
where f.item_id is not null and f.path <> private.file_path(f);
alter table public.files add constraint files_item_id_fkey
  foreign key (item_id) references public.catalog_items(id) on delete cascade;

-- Counts for the Items page: orders and pieces of all of an item's genders.
create function public.catalog_item_order_count(c public.catalog_items) returns bigint
language sql stable set search_path = '' as $$
  select count(distinct oi.order_id) from public.order_items oi join public.items i on i.id = oi.item_id
  where i.catalog_item_id = c.id
$$;
create function public.catalog_item_pieces(c public.catalog_items) returns bigint
language sql stable set search_path = '' as $$
  select coalesce(sum(oi.quantity), 0) from public.order_items oi join public.items i on i.id = oi.item_id
  where i.catalog_item_id = c.id
$$;
revoke execute on function public.catalog_item_order_count(public.catalog_items), public.catalog_item_pieces(public.catalog_items)
  from public, anon;
grant execute on function public.catalog_item_order_count(public.catalog_items), public.catalog_item_pieces(public.catalog_items)
  to authenticated;

-- What a club picks from on Submit an order: every item in every gender, with its item, style and image.
drop function public.order_entry_items();
create function public.order_entry_items()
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

-- Quotes ----------------------------------------------------------------------------------------------------------------

-- A group's name on a price: its style and its items, e.g. "Racer Jerseys: Tank, Racerback".
create function private.price_group_label(group_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.name || coalesce(': ' || (
      select string_agg(c.name, ', ' order by c.position, c.name) from public.catalog_items c where c.price_group_id = g.id
    ), '')
  from public.price_groups g join public.styles s on s.id = g.style_id
  where g.id = group_id;
$$;
revoke all on function private.price_group_label(uuid) from public, anon, authenticated;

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

  -- One row per price group, with its style's minimum checked on all the style's pieces.
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'group', jsonb_build_object('id', g.id, 'name', private.price_group_label(g.id), 'min_quantity', st.min_quantity),
      'pieces', s.pieces,
      'tier_from', t.min_quantity,
      'unit_price', t.unit_price,
      'total', round(t.unit_price * s.pieces, 2),
      'below_minimum', s.style_pieces < st.min_quantity
    ) order by st.position, g.number), '[]'::jsonb),
    sum(round(t.unit_price * s.pieces, 2)),
    bool_or(t.unit_price is null)
  into styles, style_total, style_missing
  from (
    select x.price_group_id, x.pieces, sum(x.pieces) over (partition by g2.style_id) style_pieces
    from (
      select i.price_group_id, sum(l.quantity) pieces
      from private.quote_lines(lines) l
      join public.items i on i.id = l.item_id
      where i.price_group_id is not null
      group by i.price_group_id
    ) x
    join public.price_groups g2 on g2.id = x.price_group_id
  ) s
  join public.price_groups g on g.id = s.price_group_id
  join public.styles st on st.id = g.style_id
  left join lateral (
    select t.min_quantity, t.unit_price
    from public.price_tiers t
    where t.price_group_id = g.id
    order by t.min_quantity <= total_pieces desc,
      case when t.min_quantity <= total_pieces then -t.min_quantity else t.min_quantity end
    limit 1
  ) t on true;

  -- Per-piece extras on the pieces they apply to; the design fee once per order.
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
