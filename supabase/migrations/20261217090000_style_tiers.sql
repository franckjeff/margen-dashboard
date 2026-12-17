-- Quantity tiers belong to a style. A style has its own list of tiers ("from 11 pieces", "from 21 pieces"…), and each
-- of its price groups has one price in each of them, so a style's groups can't drift onto different tiers. A style's
-- minimum per order is where its first tier starts.
--
-- price_tiers keeps price_group_id and min_quantity (the quote and the app read them); min_quantity is now copied
-- from the style's tier and follows it when the tier is moved.

create table public.style_tiers (
  id uuid primary key default gen_random_uuid(),
  style_id uuid not null references public.styles(id) on delete cascade,
  min_quantity integer not null check (min_quantity between 1 and 99999),
  unique (style_id, min_quantity)
);
alter table public.style_tiers enable row level security;
create policy "Admins have full access to style tiers" on public.style_tiers for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Clubs read style tiers" on public.style_tiers for select to authenticated
  using ((select private.my_role()) = 'club');
revoke all on public.style_tiers from public, anon;
grant select, insert, update, delete on public.style_tiers to authenticated;
create trigger read_only_while_viewing_as before insert or update or delete on public.style_tiers
  for each statement execute function private.refuse_while_viewing_as();

-- Each style's tiers today: every start any of its groups has.
insert into public.style_tiers (style_id, min_quantity)
select distinct g.style_id, t.min_quantity
from public.price_tiers t join public.price_groups g on g.id = t.price_group_id;

alter table public.price_tiers add column style_tier_id uuid references public.style_tiers(id) on delete cascade;
update public.price_tiers t set style_tier_id = st.id
from public.price_groups g, public.style_tiers st
where g.id = t.price_group_id and st.style_id = g.style_id and st.min_quantity = t.min_quantity;
alter table public.price_tiers alter column style_tier_id set not null;
alter table public.price_tiers add constraint price_tiers_price_group_id_style_tier_id_key unique (price_group_id, style_tier_id);
create index price_tiers_style_tier_id_idx on public.price_tiers (style_tier_id);

-- A price sits in one of its group's style's tiers, and starts where that tier starts. Given only min_quantity, the
-- price goes in the style's tier that starts there.
create function private.fill_price_tier() returns trigger language plpgsql set search_path = '' as $$
declare
  tier public.style_tiers;
  group_style uuid := (select g.style_id from public.price_groups g where g.id = new.price_group_id);
begin
  if new.style_tier_id is null then
    select * into tier from public.style_tiers st where st.style_id = group_style and st.min_quantity = new.min_quantity;
    if not found then
      raise exception 'The style has no tier from % pieces: add the tier first.', new.min_quantity;
    end if;
    new.style_tier_id := tier.id;
  else
    select * into tier from public.style_tiers st where st.id = new.style_tier_id;
    if tier.style_id is distinct from group_style then
      raise exception 'A price group can only have prices in its own style''s tiers.';
    end if;
  end if;
  new.min_quantity := tier.min_quantity;
  return new;
end;
$$;
create trigger price_tiers_fill before insert or update on public.price_tiers
  for each row execute function private.fill_price_tier();

-- A style's minimum is where its first tier starts; a style with no tiers keeps the one it has.
create function private.style_minimum() returns trigger language plpgsql set search_path = '' as $$
begin
  new.min_quantity := coalesce((select min(st.min_quantity) from public.style_tiers st where st.style_id = new.id), new.min_quantity);
  return new;
end;
$$;
create trigger styles_minimum before update of min_quantity on public.styles
  for each row execute function private.style_minimum();

-- A moved tier moves its prices; adding, moving or removing a tier sets the style's minimum again.
create function private.style_tier_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.min_quantity <> old.min_quantity then
    update public.price_tiers t set min_quantity = new.min_quantity where t.style_tier_id = new.id;
  end if;
  update public.styles s set min_quantity = s.min_quantity
  where s.id in (coalesce(new.style_id, old.style_id), old.style_id);
  return null;
end;
$$;
create trigger style_tiers_changed after insert or update or delete on public.style_tiers
  for each row execute function private.style_tier_changed();

-- Today's minimums from each style's first tier.
update public.styles set min_quantity = min_quantity;
