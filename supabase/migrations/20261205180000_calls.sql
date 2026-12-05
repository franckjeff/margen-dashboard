-- Calls: calls MARGEN schedules or has had with people, with their topic, who took part, a summary and the
-- transcript (formatted text).
-- Only Admins and Marketing users see and use them. The people on a call are contacts, linked to a club or a factory
-- or to nothing; athletes are contacts too. Nothing is sent when a call is scheduled.
--
-- Marketing users don't read the contacts table (apart from athletes' contacts). To find people and add new ones to a
-- call they use contact_directory(), call_link_owners() and add_call_contact(); editing and deleting contacts stays
-- with admins.

create or replace function private.is_call_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.my_role()) in ('admin', 'marketing'), false);
$$;

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> '' and length(title) <= 200),
  topic text check (length(topic) <= 200),
  scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'done', 'cancelled')),
  summary text check (length(summary) <= 10000),
  transcript text check (length(transcript) <= 500000),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  -- Kept on the call: Marketing users can't read admins' profiles.
  created_by_name text,
  created_at timestamptz not null default now()
);
create index calls_scheduled_at_idx on public.calls (scheduled_at);
create index calls_created_by_idx on public.calls (created_by);

create table public.call_contacts (
  call_id uuid not null references public.calls(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (call_id, contact_id)
);
create index call_contacts_contact_id_idx on public.call_contacts (contact_id);

-- Who created a call, set by the database and kept from then on.
create or replace function private.stamp_call_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author public.profiles;
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    select * into author from public.profiles p where p.id = new.created_by;
    new.created_by_name := coalesce(nullif(btrim(coalesce(author.first_name, '') || ' ' || coalesce(author.last_name, '')), ''), author.email);
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_by_name := old.created_by_name;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_call_creator() from public, anon, authenticated;

create trigger calls_stamp_creator
  before insert or update on public.calls
  for each row execute function private.stamp_call_creator();

alter table public.calls enable row level security;
alter table public.call_contacts enable row level security;

create policy "Admins and Marketing users read calls" on public.calls
  for select to authenticated using ((select private.is_call_user()));
create policy "Admins and Marketing users add calls" on public.calls
  for insert to authenticated with check ((select private.is_call_user()));
create policy "Admins and Marketing users change calls" on public.calls
  for update to authenticated using ((select private.is_call_user())) with check ((select private.is_call_user()));
create policy "Admins and Marketing users delete calls" on public.calls
  for delete to authenticated using ((select private.is_call_user()));

create policy "Admins and Marketing users read who's on calls" on public.call_contacts
  for select to authenticated using ((select private.is_call_user()));
create policy "Admins and Marketing users add people to calls" on public.call_contacts
  for insert to authenticated with check ((select private.is_call_user()));
create policy "Admins and Marketing users take people off calls" on public.call_contacts
  for delete to authenticated using ((select private.is_call_user()));

revoke all on public.calls, public.call_contacts from anon;

-- Every contact, with what they're linked to (Athlete, clubs, factories), for finding the people on a call.
create or replace function public.contact_directory()
returns table (id uuid, first_name text, last_name text, email text, phone text, linked text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_call_user()) then
    raise exception 'Only admins and Marketing users can look up contacts.' using errcode = '42501';
  end if;
  return query
  select c.id, c.first_name, c.last_name, c.email, c.phone,
         array(
           select 'Athlete'::text from public.athletes a where a.contact_id = c.id
           union all
           select o.name from public.organization_contacts oc join public.organizations o on o.id = oc.organization_id where oc.contact_id = c.id
           union all
           select f.name from public.factory_contacts fc join public.factories f on f.id = fc.factory_id where fc.contact_id = c.id
         )
  from public.contacts c
  order by c.last_name, c.first_name;
end;
$$;

-- The clubs and factories a new contact can be linked to.
create or replace function public.call_link_owners()
returns table (kind text, id uuid, name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_call_user()) then
    raise exception 'Only admins and Marketing users can link contacts.' using errcode = '42501';
  end if;
  return query
  select 'organization'::text, o.id, o.name from public.organizations o
  union all
  select 'factory'::text, f.id, f.name from public.factories f
  order by 3;
end;
$$;

-- Adds a new person to a call: a new contact, linked to a club or a factory when one is given (not as its default
-- contact, unless it has none yet), and put on the call. Returns the new contact's id.
create or replace function public.add_call_contact(call_id uuid, person jsonb, owner_kind text default null, owner_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  first text := btrim(coalesce(person ->> 'first_name', ''));
  last text := btrim(coalesce(person ->> 'last_name', ''));
  new_contact uuid;
begin
  if not (select private.is_call_user()) then
    raise exception 'Only admins and Marketing users can add people to calls.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.calls c where c.id = add_call_contact.call_id) then
    raise exception 'That call no longer exists.' using errcode = 'P0002';
  end if;
  if first = '' or last = '' then
    raise exception 'A contact needs a first and a last name.' using errcode = '23514';
  end if;
  if owner_kind is not null and owner_kind not in ('organization', 'factory') then
    raise exception 'A contact can be linked to an organization or a factory.' using errcode = '22023';
  end if;
  if (owner_kind is null) <> (owner_id is null) then
    raise exception 'Choose both what kind of owner and which one.' using errcode = '22023';
  end if;

  insert into public.contacts (first_name, last_name, email, phone, whatsapp)
  values (first, last, nullif(lower(btrim(person ->> 'email')), ''), nullif(btrim(person ->> 'phone'), ''),
          coalesce((person ->> 'whatsapp')::boolean, false))
  returning id into new_contact;

  if owner_kind = 'organization' then
    insert into public.organization_contacts (organization_id, contact_id) values (owner_id, new_contact);
  elsif owner_kind = 'factory' then
    insert into public.factory_contacts (factory_id, contact_id) values (owner_id, new_contact);
  end if;

  insert into public.call_contacts (call_id, contact_id) values (add_call_contact.call_id, new_contact);
  return new_contact;
end;
$$;

revoke execute on function public.contact_directory() from public, anon;
revoke execute on function public.call_link_owners() from public, anon;
revoke execute on function public.add_call_contact(uuid, jsonb, text, uuid) from public, anon;
grant execute on function public.contact_directory() to authenticated;
grant execute on function public.call_link_owners() to authenticated;
grant execute on function public.add_call_contact(uuid, jsonb, text, uuid) to authenticated;
