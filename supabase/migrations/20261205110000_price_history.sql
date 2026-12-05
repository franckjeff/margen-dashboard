-- Price history, like order history: one row each time a style, a price, an extra or an item's style is added,
-- changed or deleted, written by triggers, so every change is kept whichever page or tool made it, with who made it.
-- kind says what changed: 'style' (price_groups), 'tier' (a style's price for a quantity range), 'extra'
-- (price_extras) or 'item' (an item's style). subject names it in words, kept as it was at the time, so the history
-- still reads right after a rename or a delete. changes holds { field: { "from": old, "to": new } }.
-- Admins read it. Nobody can write or change it through the API.
--
-- To undo: supabase/rollbacks/20261205110000_price_history_rollback.sql.

create table public.price_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('style', 'tier', 'extra', 'item')),
  subject text not null,
  action text not null check (action in ('created', 'updated', 'deleted')),
  changes jsonb not null default '{}'::jsonb,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_by_name text,
  -- The time of each change itself, so several changes saved together keep their order.
  changed_at timestamptz not null default clock_timestamp()
);

create index price_events_changed_at_idx on public.price_events (changed_at desc);
create index price_events_changed_by_idx on public.price_events (changed_by);

alter table public.price_events enable row level security;
revoke all on public.price_events from anon;

create policy "Admins read price history" on public.price_events
  for select to authenticated using ((select private.is_admin()));

-- The fields of old and new that differ, as { field: { from, to } }.
create function private.price_changes(old_row jsonb, new_row jsonb, fields text[])
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  changes jsonb := '{}'::jsonb;
  field text;
begin
  foreach field in array fields loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;
  return changes;
end;
$$;

create function private.log_price_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  new_row jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  kind text;
  subject text;
  changes jsonb;
  group_id uuid;
  group_name text;
begin
  if tg_table_name = 'price_groups' then
    kind := 'style';
    subject := coalesce(new_row ->> 'name', old_row ->> 'name');
    changes := private.price_changes(old_row, new_row, array['name', 'min_quantity']);
  elsif tg_table_name = 'price_tiers' then
    kind := 'tier';
    group_id := coalesce(new_row ->> 'price_group_id', old_row ->> 'price_group_id')::uuid;
    select g.name into group_name from public.price_groups g where g.id = group_id;
    -- A style's prices deleted with the style itself: the style's own entry says so.
    if group_name is null then
      return null;
    end if;
    -- The style and the range, as it is after the change (before it, for a deleted range).
    subject := format('%s, from %s pieces', group_name, coalesce(new_row ->> 'min_quantity', old_row ->> 'min_quantity'));
    changes := private.price_changes(old_row, new_row, array['min_quantity', 'unit_price']);
  elsif tg_table_name = 'price_extras' then
    kind := 'extra';
    subject := coalesce(new_row ->> 'label', old_row ->> 'label');
    changes := private.price_changes(old_row, new_row, array['label', 'unit_price']);
  else
    -- Items: only their style is price history; the rest belongs to the item.
    if coalesce(old_row -> 'price_group_id', 'null') = coalesce(new_row -> 'price_group_id', 'null') or tg_op = 'DELETE' then
      return null;
    end if;
    kind := 'item';
    subject := new_row ->> 'name';
    changes := jsonb_build_object('style', jsonb_build_object(
      'from', (select to_jsonb(g.name) from public.price_groups g where g.id = (old_row ->> 'price_group_id')::uuid),
      'to', (select to_jsonb(g.name) from public.price_groups g where g.id = (new_row ->> 'price_group_id')::uuid)));
    -- An item left without a style because its style was deleted: the style's own entry says so.
    if changes #> '{style,from}' = 'null' and changes #> '{style,to}' = 'null' then
      return null;
    end if;
    insert into public.price_events (kind, subject, action, changes, changed_by)
    values (kind, subject, 'updated', changes, (select id from public.profiles where id = (select auth.uid())));
    return null;
  end if;

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  insert into public.price_events (kind, subject, action, changes, changed_by)
  values (
    kind,
    subject,
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    -- Null when the change came from outside the app (the SQL editor, a migration).
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$$;

revoke all on function private.log_price_event() from public, anon, authenticated;
revoke all on function private.price_changes(jsonb, jsonb, text[]) from public, anon, authenticated;

create trigger price_groups_audit
  after insert or update or delete on public.price_groups
  for each row execute function private.log_price_event();
create trigger price_tiers_audit
  after insert or update or delete on public.price_tiers
  for each row execute function private.log_price_event();
create trigger price_extras_audit
  after insert or update or delete on public.price_extras
  for each row execute function private.log_price_event();
create trigger items_price_audit
  after insert or update of price_group_id on public.items
  for each row execute function private.log_price_event();

-- The name of whoever made the change, kept after their account is deleted (as order history does).
create trigger stamp_price_event_author
  before insert on public.price_events
  for each row execute function private.stamp_order_event_author();
