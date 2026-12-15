-- Athletes keep their own clubs and sponsors: an Athlete account may now change them on My athlete page (save_athlete
-- now keeps them, and the guard trigger no longer refuses them). Their status (active or former) is still MARGEN's to set.
create or replace function private.athletes_keep_margen_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not (select private.is_admin()) and not (select private.is_marketing())
     and new.status is distinct from old.status then
    raise exception 'Only MARGEN can change an athlete''s status.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Saving an athlete page: clubs and sponsors are now kept from anyone who may save it (MARGEN or the athlete
-- themselves); only status stays MARGEN's. Otherwise as before.
create or replace function public.save_athlete(athlete_id uuid, person jsonb, profile jsonb, contact_id uuid default null)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  is_margen boolean := (select private.is_admin()) or (select private.is_marketing());
  the_contact uuid := save_athlete.contact_id;
  the_athlete uuid := save_athlete.athlete_id;
  first text := btrim(coalesce(person ->> 'first_name', ''));
  last text := btrim(coalesce(person ->> 'last_name', ''));
  old_athlete public.athletes;
begin
  if the_athlete is null then
    if not is_margen then
      raise exception 'Only MARGEN can add athletes.' using errcode = '42501';
    end if;
    if the_contact is not null then
      if not (select private.is_admin()) then
        raise exception 'Only admins can make a contact an athlete.' using errcode = '42501';
      end if;
      if not exists (select 1 from public.contacts c where c.id = the_contact) then
        raise exception 'That contact no longer exists.' using errcode = 'P0002';
      end if;
      if exists (select 1 from public.athletes a where a.contact_id = the_contact) then
        raise exception 'That contact is already an athlete.' using errcode = '23505';
      end if;
    end if;
  else
    if not is_margen and the_athlete is distinct from (select private.my_athlete()) then
      raise exception 'You can only change your own athlete details.' using errcode = '42501';
    end if;
    select * into old_athlete from public.athletes a where a.id = the_athlete;
    if not found then
      raise exception 'That athlete no longer exists.' using errcode = 'P0002';
    end if;
    the_contact := old_athlete.contact_id;
  end if;

  if first = '' or last = '' then
    raise exception 'An athlete needs a first and a last name.' using errcode = '23514';
  end if;

  if the_contact is null then
    insert into public.contacts (first_name, last_name) values (first, last) returning id into the_contact;
  end if;

  update public.contacts c set
    first_name = first,
    last_name = last,
    email = nullif(lower(btrim(person ->> 'email')), ''),
    phone = nullif(btrim(person ->> 'phone'), ''),
    whatsapp = coalesce((person ->> 'whatsapp')::boolean, false),
    address_line1 = nullif(btrim(person ->> 'address_line1'), ''),
    address_line2 = nullif(btrim(person ->> 'address_line2'), ''),
    city = nullif(btrim(person ->> 'city'), ''),
    postal_code = nullif(btrim(person ->> 'postal_code'), ''),
    state = nullif(btrim(person ->> 'state'), ''),
    country = nullif(btrim(person ->> 'country'), '')
  where c.id = the_contact;

  if the_athlete is null then
    insert into public.athletes (contact_id, date_of_birth, disciplines, social_handle, top_size, bottom_size,
                                 jersey_name, jersey_colors, clubs, sponsors, status)
    values (
      the_contact,
      nullif(profile ->> 'date_of_birth', '')::date,
      coalesce(array(select jsonb_array_elements_text(profile -> 'disciplines')), '{}'),
      nullif(btrim(profile ->> 'social_handle'), ''),
      nullif(profile ->> 'top_size', ''),
      nullif(btrim(profile ->> 'bottom_size'), ''),
      nullif(btrim(profile ->> 'jersey_name'), ''),
      nullif(btrim(profile ->> 'jersey_colors'), ''),
      coalesce(array(select jsonb_array_elements_text(profile -> 'clubs')), '{}'),
      coalesce(array(select jsonb_array_elements_text(profile -> 'sponsors')), '{}'),
      coalesce(nullif(profile ->> 'status', ''), 'active'))
    returning id into the_athlete;
  else
    update public.athletes a set
      date_of_birth = nullif(profile ->> 'date_of_birth', '')::date,
      disciplines = coalesce(array(select jsonb_array_elements_text(profile -> 'disciplines')), '{}'),
      social_handle = nullif(btrim(profile ->> 'social_handle'), ''),
      top_size = nullif(profile ->> 'top_size', ''),
      bottom_size = nullif(btrim(profile ->> 'bottom_size'), ''),
      jersey_name = nullif(btrim(profile ->> 'jersey_name'), ''),
      jersey_colors = nullif(btrim(profile ->> 'jersey_colors'), ''),
      clubs = case when profile ? 'clubs'
                   then coalesce(array(select jsonb_array_elements_text(profile -> 'clubs')), '{}') else old_athlete.clubs end,
      sponsors = case when profile ? 'sponsors'
                      then coalesce(array(select jsonb_array_elements_text(profile -> 'sponsors')), '{}') else old_athlete.sponsors end,
      status = case when is_margen and profile ? 'status'
                    then coalesce(nullif(profile ->> 'status', ''), 'active') else old_athlete.status end
    where a.id = the_athlete;
  end if;

  return the_athlete;
end;
$function$;
