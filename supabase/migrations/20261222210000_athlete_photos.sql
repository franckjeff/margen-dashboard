-- A profile photo for each athlete: a 1080 x 1080 JPEG and a small 160 x 160 copy for lists, kept in R2 under
-- athletes/<athlete>/ like other files. The two are always added, replaced and removed together.
--
-- Admins, Marketing users and the athlete see both and change them. Other athletes only get the small photo of athletes
-- going to an event (event_going and going_photo_paths). Photos are saved through the files edge function alone, which
-- checks their real size first: nobody can add an athlete's file row from the browser.
alter table public.files
  add column athlete_id uuid references public.athletes(id) on delete cascade,
  add column photo_size text check (photo_size in ('full', 'small'));
alter table public.files drop constraint files_one_parent;
alter table public.files add constraint files_one_parent check (num_nonnulls(call_id, task_id, bug_report_id, item_id, athlete_id) = 1);
alter table public.files add constraint files_athlete_photo check (
  (athlete_id is null) = (photo_size is null) and (athlete_id is null or content_type = 'image/jpeg'));
create unique index files_athlete_photo_idx on public.files (athlete_id, photo_size) where athlete_id is not null;

create or replace function private.file_path(f public.files)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
      when f.athlete_id is not null then 'athletes/' || f.athlete_id || '/photo-' || f.photo_size || '-' || f.id
      when f.item_id is not null then 'items/' || f.item_id || '/front-' || f.id
      when f.task_id is not null then 'tasks/' || f.task_id || '/' || f.id
      when f.call_id is not null then 'calls/' || f.call_id || '/' || f.id
      else 'bug-reports/' || f.bug_report_id || '/' || f.id
    end
    || case f.content_type
         when 'image/jpeg' then '.jpg'
         when 'image/png' then '.png'
         when 'image/webp' then '.webp'
         when 'image/gif' then '.gif'
         when 'application/pdf' then '.pdf'
         when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then '.xlsx'
         when 'application/vnd.ms-excel' then '.xls'
         when 'text/csv' then '.csv'
         when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then '.docx'
         when 'text/plain' then '.txt'
       end;
$$;

create policy "Admins, Marketing and the athlete see an athlete's photo" on public.files
  for select to authenticated
  using (athlete_id is not null and (
    (select private.is_admin()) or (select private.is_marketing()) or athlete_id = (select private.my_athlete())));

-- Whether the signed-in user may change this athlete's photo. Never while viewing as someone else.
create function public.can_change_athlete_photo(athlete uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (private.is_admin() or private.is_marketing() or athlete = private.my_athlete())
      and not private.viewing_as()
      and exists (select 1 from public.athletes a where a.id = athlete),
    false);
$$;
revoke all on function public.can_change_athlete_photo(uuid) from public, anon;
grant execute on function public.can_change_athlete_photo(uuid) to authenticated;

-- One line in the Athlete history: photo from (had one) to (has one).
create function private.record_athlete_photo(athlete uuid, had boolean, has boolean, by_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.athlete_events (athlete_id, athlete_name, action, changes, changed_by)
  select a.id, btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'updated',
         jsonb_build_object('photo', jsonb_build_object('from', had, 'to', has)), by_user
  from public.athletes a join public.contacts c on c.id = a.contact_id
  where a.id = athlete;
$$;
revoke all on function private.record_athlete_photo(uuid, boolean, boolean, uuid) from public;

-- Called by the files edge function once both files are in R2 and it has checked who is asking
-- (can_change_athlete_photo): swaps the pair in one go.
create function public.save_athlete_photo(athlete uuid, by_user uuid, full_id uuid, full_bytes integer, small_id uuid, small_bytes integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  had boolean;
begin
  -- Two saves at once take turns.
  perform 1 from public.athletes a where a.id = athlete for update;
  if not found then
    raise exception 'That athlete no longer exists.';
  end if;
  delete from public.files f where f.athlete_id = athlete;
  had := found;
  insert into public.files (id, athlete_id, photo_size, name, content_type, size_bytes, uploaded_by) values
    (full_id, athlete, 'full', 'photo.jpg', 'image/jpeg', full_bytes, by_user),
    (small_id, athlete, 'small', 'photo-small.jpg', 'image/jpeg', small_bytes, by_user);
  perform private.record_athlete_photo(athlete, had, true, by_user);
end;
$$;
revoke all on function public.save_athlete_photo(uuid, uuid, uuid, integer, uuid, integer) from public, anon, authenticated;
grant execute on function public.save_athlete_photo(uuid, uuid, uuid, integer, uuid, integer) to service_role;

create function public.remove_athlete_photo(athlete uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_change_athlete_photo(athlete) then
    raise exception 'You can''t change this photo.' using errcode = '42501';
  end if;
  delete from public.files f where f.athlete_id = athlete;
  if found then
    perform private.record_athlete_photo(athlete, true, false, (select auth.uid()));
  end if;
end;
$$;
revoke all on function public.remove_athlete_photo(uuid) from public, anon;
grant execute on function public.remove_athlete_photo(uuid) to authenticated;

-- Athletes also get the small photo of everyone going to an event.
drop function public.event_going();
create function public.event_going()
returns table (event_id uuid, athlete_id uuid, first_name text, last_name text, home text, small_photo_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select ea.event_id, ea.athlete_id, c.first_name, c.last_name,
    -- The same places as homeOf in src/features/athletes/athleteFields.tsx.
    case
      when c.state ~* 'hawai' then 'hawaii'
      when c.state ~* 'tahiti' or btrim(c.country) ~* '^(french polynesia|tahiti)$' then 'tahiti'
      when btrim(c.country) ~* '^(united states( of america)?|usa|us|u\.s\.a?\.?)$' then 'usa'
      when btrim(c.country) ~* '^(fiji|fj)$' then 'fiji'
    end,
    f.id
  from public.event_athletes ea
  join public.athletes a on a.id = ea.athlete_id
  join public.contacts c on c.id = a.contact_id
  left join public.files f on f.athlete_id = a.id and f.photo_size = 'small'
  where (select private.my_athlete()) is not null
  order by c.first_name, c.last_name;
$$;
revoke all on function public.event_going() from public, anon;
grant execute on function public.event_going() to authenticated;
comment on function public.event_going() is 'Who is going to each event, by name, home flag and small photo only, for athlete users. Nobody else gets any rows.';

-- Where those small photos are in R2, for the files edge function to make links to. Athlete users only, and only the
-- small photo of an athlete going to an event.
create function public.going_photo_paths(ids uuid[])
returns table (id uuid, path text)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.path
  from public.files f
  where f.id = any(ids)
    and f.photo_size = 'small'
    and (select private.my_athlete()) is not null
    and exists (select 1 from public.event_athletes ea where ea.athlete_id = f.athlete_id);
$$;
revoke all on function public.going_photo_paths(uuid[]) from public, anon;
grant execute on function public.going_photo_paths(uuid[]) to authenticated;
