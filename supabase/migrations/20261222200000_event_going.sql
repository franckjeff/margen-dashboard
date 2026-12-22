-- Athletes see who else is going to each event, so they can meet up and race as a team: names and the home flag
-- only. The athletes', contacts' and event_athletes rules don't change, so nothing else about another athlete can be read.
create function public.event_going()
returns table (event_id uuid, athlete_id uuid, first_name text, last_name text, home text)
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
    end
  from public.event_athletes ea
  join public.athletes a on a.id = ea.athlete_id
  join public.contacts c on c.id = a.contact_id
  where (select private.my_athlete()) is not null
  order by c.first_name, c.last_name;
$$;
revoke all on function public.event_going() from public, anon;
grant execute on function public.event_going() to authenticated;
comment on function public.event_going() is 'Who is going to each event, by name and home flag only, for athlete users. Nobody else gets any rows.';
