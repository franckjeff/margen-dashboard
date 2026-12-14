-- View as: an admin sees the app exactly as another (non-admin) user does, read only, for up to 30 minutes, without
-- their password. The view-as function signs in as that user on the admin's behalf and records the sign-in session
-- here. While a request comes from such a session, every change to a public table is refused, and once the view has
-- ended or passed its time every request is refused. Each view stays here as the log admins read.

create table public.view_as_sessions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique,
  viewer_id uuid references public.profiles (id) on delete set null,
  viewer_name text,
  target_id uuid references public.profiles (id) on delete set null,
  target_name text,
  target_role text,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  stopped_at timestamptz
);
create index view_as_sessions_started_at_idx on public.view_as_sessions (started_at desc);
alter table public.view_as_sessions enable row level security;
create policy "Admins read who viewed as whom" on public.view_as_sessions
  for select to authenticated
  using ((select private.is_admin()));

-- Whether this request comes from a View as session (one recorded above), ended or not.
create function private.viewing_as()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.view_as_sessions v
    where v.session_id = nullif(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'session_id', '')::uuid
  );
$$;

-- Refuses any change made from a View as session. On every public table, once per statement.
create function private.refuse_while_viewing_as()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.viewing_as() then
    raise exception 'You''re viewing as someone else, which is read only: nothing can be changed.' using errcode = '42501';
  end if;
  return null;
end;
$$;

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format(
      'create trigger read_only_while_viewing_as before insert or update or delete on public.%I
         for each statement execute function private.refuse_while_viewing_as()', t);
  end loop;
end;
$$;

-- Run before every request to the database's web API: a View as session that has ended or passed its time gets
-- nothing more. Everyone else goes straight through. In public, as the web API needs it for signed-out visitors too.
create function public.check_view_as_request()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  sid uuid := nullif(coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb ->> 'session_id', '')::uuid;
begin
  if sid is not null and exists (
    select 1 from public.view_as_sessions v
    where v.session_id = sid and (v.stopped_at is not null or v.expires_at <= now())
  ) then
    raise exception 'This View as has ended. Close this tab.' using errcode = '42501';
  end if;
end;
$$;
grant execute on function public.check_view_as_request() to anon, authenticated;
alter role authenticator set pgrst.db_pre_request to 'public.check_view_as_request';
notify pgrst, 'reload config';

-- Signing in for a View as counts as the user signing in. The view-as function puts their last sign-in back as it was.
create function public.keep_last_sign_in(who uuid, was timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  update auth.users set last_sign_in_at = was where id = who;
$$;
revoke execute on function public.keep_last_sign_in(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.keep_last_sign_in(uuid, timestamptz) to service_role;
