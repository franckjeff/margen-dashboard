-- Events: the races athletes go to, each with a date, a name and where it is (country and state). An athlete can go
-- to several events, and an event has several athletes.
--
-- Admins, Marketing, Athlete and Dealer accounts see every event and add events. Whoever added an event can edit it;
-- admins and Marketing users edit any. Only admins delete events.
-- Who goes to an event: admins and Marketing users see and set it for every athlete; an Athlete account sees and sets
-- only its own athlete's. Dealers see events but not who goes, as they don't see athletes.
--
-- To undo: supabase/rollbacks/20261130230000_events_rollback.sql.

-- The signed-in user's kind of account, or null when they're disabled.
create function private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid()) and disabled_at is null;
$$;
revoke all on function private.my_role() from public, anon;
grant execute on function private.my_role() to authenticated;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and length(name) <= 200),
  event_date date not null,
  state text check (length(state) <= 100),
  country text check (length(country) <= 100),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index events_event_date_idx on public.events (event_date);
create index events_created_by_idx on public.events (created_by);
alter table public.events enable row level security;

create policy "Event users read events" on public.events
  for select to authenticated using ((select private.my_role()) in ('admin', 'marketing', 'athlete', 'dealer'));
create policy "Event users add events" on public.events
  for insert to authenticated
  with check ((select private.my_role()) in ('admin', 'marketing', 'athlete', 'dealer') and created_by = (select auth.uid()));
create policy "Admins and Marketing users edit events" on public.events
  for update to authenticated
  using ((select private.my_role()) in ('admin', 'marketing')) with check ((select private.my_role()) in ('admin', 'marketing'));
create policy "Event users edit the events they added" on public.events
  for update to authenticated
  using (created_by = (select auth.uid()) and (select private.my_role()) in ('athlete', 'dealer'))
  with check (created_by = (select auth.uid()));
create policy "Admins delete events" on public.events
  for delete to authenticated using ((select private.is_admin()));

-- Who goes to which event.
create table public.event_athletes (
  event_id uuid not null references public.events(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, athlete_id)
);
create index event_athletes_athlete_id_idx on public.event_athletes (athlete_id);
alter table public.event_athletes enable row level security;

create policy "Admins and Marketing users read who goes to events" on public.event_athletes
  for select to authenticated using ((select private.my_role()) in ('admin', 'marketing'));
create policy "Admins and Marketing users add athletes to events" on public.event_athletes
  for insert to authenticated with check ((select private.my_role()) in ('admin', 'marketing'));
create policy "Admins and Marketing users remove athletes from events" on public.event_athletes
  for delete to authenticated using ((select private.my_role()) in ('admin', 'marketing'));
create policy "Athlete users read their events" on public.event_athletes
  for select to authenticated using (athlete_id = (select private.my_athlete()));
create policy "Athlete users go to events" on public.event_athletes
  for insert to authenticated with check (athlete_id = (select private.my_athlete()));
create policy "Athlete users stop going to events" on public.event_athletes
  for delete to authenticated using (athlete_id = (select private.my_athlete()));
