-- A personal Dashboard: each user arranges their Dashboard's sections (order, hidden or shown, full or half
-- width) and picks the blocks of its Counts section with Customize. The arrangement is kept on their profile so
-- it follows them to any device.
--
-- dashboard_layout is a list like [{"id": "tasks"}, {"id": "notes", "half": true}, {"id": "errors", "hidden": true},
-- {"id": "counts", "tiles": ["orders", "open_leads"]}]: "tiles" are the Counts section's blocks, in order.
-- Empty (null) means the usual layout. The app ignores sections it doesn't know and adds new ones at the end.
-- Users save only their own, through set_my_dashboard_layout.
--
-- To undo it: supabase/rollbacks/20261128160000_dashboard_layout_rollback.sql.

alter table public.profiles add column dashboard_layout jsonb;

create function public.set_my_dashboard_layout(layout jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if layout is not null and (
    jsonb_typeof(layout) <> 'array'
    or jsonb_array_length(layout) > 30
    or exists (
      select 1
      from jsonb_array_elements(layout) e
      where case
        when jsonb_typeof(e) <> 'object' then true
        else jsonb_typeof(e -> 'id') is distinct from 'string'
          or length(e ->> 'id') not between 1 and 40
          or (e ? 'hidden' and jsonb_typeof(e -> 'hidden') <> 'boolean')
          or (e ? 'half' and jsonb_typeof(e -> 'half') <> 'boolean')
          or (e ? 'tiles' and case
            when jsonb_typeof(e -> 'tiles') <> 'array' then true
            else jsonb_array_length(e -> 'tiles') > 40
              or exists (
                select 1 from jsonb_array_elements(e -> 'tiles') t
                where jsonb_typeof(t) <> 'string' or length(t #>> '{}') not between 1 and 40
              )
          end)
          or exists (select 1 from jsonb_object_keys(e) k where k not in ('id', 'hidden', 'half', 'tiles'))
      end
    )
  ) then
    raise exception 'That isn''t a Dashboard layout.' using errcode = '22023';
  end if;
  update public.profiles p set dashboard_layout = layout where p.id = auth.uid();
end;
$$;

revoke all on function public.set_my_dashboard_layout(jsonb) from public, anon;
grant execute on function public.set_my_dashboard_layout(jsonb) to authenticated;
