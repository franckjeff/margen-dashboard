-- Athlete history, like order history: one row each time an athlete is added, changed or deleted, written by a
-- trigger, so every change is kept whichever page, import or tool made it, with who made it.
-- changes holds { field: { "from": old, "to": new } } for the fields that changed.
-- athlete_id has no foreign key on purpose: the history outlives a deleted athlete.
-- Admins and Marketing users, who manage athletes, read it. Nobody can write or change it through the API.
--
-- To undo: supabase/rollbacks/20261130220000_athlete_history_rollback.sql.

create table public.athlete_events (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null,
  athlete_name text not null,
  action text not null check (action in ('created', 'updated', 'deleted')),
  changes jsonb not null default '{}'::jsonb,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_by_name text,
  changed_at timestamptz not null default now()
);

create index athlete_events_athlete_id_idx on public.athlete_events (athlete_id, changed_at desc);
create index athlete_events_changed_by_idx on public.athlete_events (changed_by);

alter table public.athlete_events enable row level security;

create policy "Admins read athlete history" on public.athlete_events
  for select to authenticated using ((select private.is_admin()));
create policy "Marketing users read athlete history" on public.athlete_events
  for select to authenticated using ((select private.is_marketing()));

create function private.log_athlete_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  new_row jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  changes jsonb := '{}'::jsonb;
  field text;
begin
  foreach field in array array[
    'first_name', 'last_name', 'state', 'country', 'date_of_birth', 'disciplines', 'status', 'email', 'phone',
    'social_handle', 'delivery_address', 'top_size', 'bottom_size', 'jersey_name', 'jersey_colors', 'clubs', 'sponsors'
  ] loop
    if coalesce(old_row -> field, 'null') is distinct from coalesce(new_row -> field, 'null') then
      changes := changes || jsonb_build_object(field, jsonb_build_object('from', old_row -> field, 'to', new_row -> field));
    end if;
  end loop;

  if tg_op = 'UPDATE' and changes = '{}'::jsonb then
    return null;
  end if;

  insert into public.athlete_events (athlete_id, athlete_name, action, changes, changed_by)
  values (
    coalesce(new.id, old.id),
    btrim(coalesce(new.first_name, old.first_name) || ' ' || coalesce(new.last_name, old.last_name)),
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
    changes,
    -- Null when the change came from outside the app (an import, the SQL editor).
    (select id from public.profiles where id = (select auth.uid()))
  );
  return null;
end;
$$;

create trigger athletes_audit
  after insert or update or delete on public.athletes
  for each row execute function private.log_athlete_event();

-- The name of whoever made the change, kept after their account is deleted (as order history does).
create trigger stamp_athlete_event_author
  before insert on public.athlete_events
  for each row execute function private.stamp_order_event_author();

-- Athletes added before the history start with an "Added" entry on the day they were added.
insert into public.athlete_events (athlete_id, athlete_name, action, changes, changed_at)
select a.id, btrim(a.first_name || ' ' || a.last_name), 'created',
  jsonb_build_object('first_name', jsonb_build_object('to', a.first_name), 'last_name', jsonb_build_object('to', a.last_name)),
  a.created_at
from public.athletes a;
