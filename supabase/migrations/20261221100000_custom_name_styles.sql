-- Custom names only where they're printed: an order line or order request line can have a custom name only when its
-- item's style has a name print add-on (an add-on charged on each named piece), such as Racer Jerseys. Lines there
-- are now keep their names.

create function private.check_line_name() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  style_name text;
begin
  if new.custom_name is null then
    return new;
  end if;
  select s.name into style_name
  from public.items i join public.catalog_items c on c.id = i.catalog_item_id join public.styles s on s.id = c.style_id
  where i.id = new.item_id
    and not exists (select 1 from public.style_addons a where a.style_id = s.id and a.charge = 'named');
  if style_name is not null then
    raise exception '% can''t have a custom name: only styles with a name print add-on can.', style_name
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.check_line_name() from public, anon, authenticated;
create trigger order_items_check_name before insert or update of item_id, custom_name on public.order_items
  for each row execute function private.check_line_name();
create trigger order_request_lines_check_name before insert or update of item_id, custom_name on public.order_request_lines
  for each row execute function private.check_line_name();
