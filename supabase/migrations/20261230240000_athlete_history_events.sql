-- An athlete's history keeps the events added to them and taken off, with who did it, under the name the event had then.
-- An event deleted while athletes were going to it is kept on each of them.
create function private.log_athlete_race() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  race public.event_athletes := case when tg_op = 'DELETE' then old else new end;
begin
  -- Nothing to keep when the athlete is being deleted, or the event, which log_deleted_race has already kept.
  insert into public.athlete_events (athlete_id, athlete_name, action, changes, changed_by)
  select a.id, btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'updated',
         jsonb_build_object('event', jsonb_build_object(case when tg_op = 'DELETE' then 'from' else 'to' end, e.name)),
         (select p.id from public.profiles p where p.id = (select auth.uid()))
  from public.athletes a
  join public.contacts c on c.id = a.contact_id
  join public.events e on e.id = race.event_id
  where a.id = race.athlete_id;
  return null;
end;
$$;
create trigger event_athletes_history after insert or delete on public.event_athletes
  for each row execute function private.log_athlete_race();

create function private.log_deleted_race() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.athlete_events (athlete_id, athlete_name, action, changes, changed_by)
  select a.id, btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'updated',
         jsonb_build_object('event', jsonb_build_object('from', old.name, 'deleted', true)),
         (select p.id from public.profiles p where p.id = (select auth.uid()))
  from public.event_athletes g
  join public.athletes a on a.id = g.athlete_id
  join public.contacts c on c.id = a.contact_id
  where g.event_id = old.id;
  return old;
end;
$$;
create trigger events_deleted_history before delete on public.events
  for each row execute function private.log_deleted_race();

revoke all on function private.log_athlete_race(), private.log_deleted_race() from public, anon, authenticated;
