-- @ mentions in notes. Typing @ in a Notes box offers the admins, Marketing and Designer users who can read that note
-- (mentionable_people); once the note is saved, the app records who it tags (mention_in_note). Each person tagged gets
-- an email (note_mention) and sees the note in Mentions on their Dashboard until they tick it off (mention_done).
-- The note's text keeps "@Their Name" as typed; note_mentions keeps who that is.

-- Whether this person can be tagged on a note about this record: an active admin, Marketing or Designer user who can
-- read such a note. Mirrors the notes' read rules: admins read every note; Marketing reads project, task and athlete
-- notes; a Designer reads the notes on tasks given to them; anyone reads the notes on bug reports they made. Notes
-- for admins only are for admins only.
create function private.may_mention(person uuid, subject text, subject_id uuid, admins_only boolean default false)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = person and p.disabled_at is null and p.role in ('admin', 'marketing', 'designer')
      and (
        p.role = 'admin'
        or (not admins_only and (
          (p.role = 'marketing' and subject in ('project_id', 'task_id', 'athlete_id'))
          or (p.role = 'designer' and subject = 'task_id'
              and exists (select 1 from public.tasks t where t.id = subject_id and t.assignee_id = person))
          or (subject = 'bug_report_id'
              and exists (select 1 from public.bug_reports b where b.id = subject_id and b.reported_by = person))
        ))
      )
  );
$$;

-- Who the signed-in person can tag on a note about this record, by name, for the @ list. Only for someone who can
-- write notes there (the notes' own rules decide whether the note is saved).
create function public.mentionable_people(subject text, subject_id uuid, admins_only boolean default false)
returns table (id uuid, name text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email), p.role
  from public.profiles p
  where subject in ('contact_id', 'athlete_id', 'factory_id', 'organization_id', 'order_id', 'lead_id', 'task_id', 'bug_report_id', 'project_id')
    and (select private.my_role()) in ('admin', 'marketing', 'designer')
    and p.id is distinct from (select auth.uid())
    and private.may_mention(p.id, subject, subject_id, coalesce(admins_only, false))
  order by 2;
$$;
revoke all on function public.mentionable_people(text, uuid, boolean) from public, anon;
grant execute on function public.mentionable_people(text, uuid, boolean) to authenticated;

create table public.note_mentions (
  note_id uuid not null references public.notes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The name as tagged, so the note can show it highlighted to anyone who reads it.
  mentioned_name text not null,
  created_at timestamptz not null default now(),
  -- Ticked off on their Dashboard.
  done_at timestamptz,
  primary key (note_id, user_id)
);
create index note_mentions_user_open_idx on public.note_mentions (user_id) where done_at is null;
alter table public.note_mentions enable row level security;
revoke all on table public.note_mentions from anon, authenticated;
grant select on table public.note_mentions to authenticated;
-- Whoever can read the note sees who it tags; the person tagged sees their own.
create policy "Read the mentions on notes you can read" on public.note_mentions
  for select to authenticated
  using (user_id = (select auth.uid()) or note_id in (select n.id from public.notes n));
create trigger read_only_while_viewing_as before insert or update or delete on public.note_mentions
  for each statement execute function private.refuse_while_viewing_as();

-- Record who a note just saved tags, and email them. Only by the note's author, within 10 minutes of writing it, and
-- only for people who may be tagged there (anyone else is left out). Returns how many were tagged.
create function public.mention_in_note(note_id uuid, people uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n public.notes;
  subject text;
  subject_id uuid;
  added integer;
begin
  select * into n from public.notes where id = mention_in_note.note_id;
  if n.id is null or n.created_by is distinct from auth.uid() or n.created_at < now() - interval '10 minutes' then
    raise exception 'Only the person who just wrote a note can tag people in it.' using errcode = '42501';
  end if;
  if private.viewing_as() then
    raise exception 'You''re viewing as someone else, which is read only: nothing can be changed.' using errcode = '42501';
  end if;
  select k, v into subject, subject_id from (values
    ('contact_id', n.contact_id), ('athlete_id', n.athlete_id), ('factory_id', n.factory_id),
    ('organization_id', n.organization_id), ('order_id', n.order_id), ('lead_id', n.lead_id), ('task_id', n.task_id),
    ('bug_report_id', n.bug_report_id), ('project_id', n.project_id)) s(k, v)
  where v is not null limit 1;

  with tagged as (
    insert into public.note_mentions (note_id, user_id, mentioned_name)
    select n.id, p.id, coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email)
    from public.profiles p
    where p.id = any (people) and p.id is distinct from n.created_by
      and private.may_mention(p.id, subject, subject_id, n.admins_only)
    on conflict do nothing
    returning user_id
  ), emailed as (
    insert into public.email_outbox (kind, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
    select 'note_mention', n.id, p.id,
           nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
           nullif(lower(btrim(p.email)), ''),
           case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
           case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
           now()
    from public.profiles p join tagged t on t.user_id = p.id
    on conflict do nothing
    returning 1
  )
  select count(*) into added from tagged;
  return added;
end;
$$;
revoke all on function public.mention_in_note(uuid, uuid[]) from public, anon;
grant execute on function public.mention_in_note(uuid, uuid[]) to authenticated;

-- Tick a mention off the signed-in person's Dashboard.
create function public.mention_done(note_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.note_mentions m set done_at = now()
  where m.note_id = mention_done.note_id and m.user_id = (select auth.uid()) and m.done_at is null and not private.viewing_as();
$$;
revoke all on function public.mention_done(uuid) from public, anon;
grant execute on function public.mention_done(uuid) to authenticated;

-- The email: who tagged them, on what, the note, and a link to it.
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind = any (array[
  'order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory',
  'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added', 'meeting_proposed', 'meeting_accepted',
  'meeting_declined', 'meeting_cancelled', 'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed',
  'job_sheet_added', 'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention']));

create or replace function private.email_kinds()
 returns text[]
 language sql
 immutable
 set search_path to ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
               'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention'];
$$;

create function private.mention_email_details(note_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'body', n.body,
    'written_by', coalesce(n.author_name, nullif(btrim(coalesce(au.first_name, '') || ' ' || coalesce(au.last_name, '')), ''), au.email),
    'written_at', n.created_at,
    'where_kind', case when n.contact_id is not null then 'contact' when n.organization_id is not null then 'organization'
                       when n.factory_id is not null then 'factory' when n.order_id is not null then 'order'
                       when n.lead_id is not null then 'lead' when n.task_id is not null then 'task'
                       when n.bug_report_id is not null then 'bug report' when n.project_id is not null then 'project'
                       else 'athlete' end,
    'where_name', coalesce(btrim(c.first_name || ' ' || c.last_name), o.name, f.name, ord.margen_order_id,
                           btrim(l.first_name || ' ' || l.last_name), t.title, b.title, pr.name, btrim(ac.first_name || ' ' || ac.last_name)),
    'path', case when n.contact_id is not null then 'contacts/' || n.contact_id when n.organization_id is not null then 'organizations/' || n.organization_id
                 when n.factory_id is not null then 'factories/' || n.factory_id when n.order_id is not null then 'customs/' || n.order_id
                 when n.lead_id is not null then 'leads/' || n.lead_id when n.task_id is not null then 'tasks/' || n.task_id
                 when n.bug_report_id is not null then 'bugs/' || n.bug_report_id when n.project_id is not null then 'projects/' || n.project_id
                 else 'athletes/' || n.athlete_id end,
    'first_name', (select p.first_name from public.profiles p where p.id = mention_email_details.recipient_id))
  from public.notes n
  left join public.profiles au on au.id = n.created_by
  left join public.contacts c on c.id = n.contact_id
  left join public.organizations o on o.id = n.organization_id
  left join public.factories f on f.id = n.factory_id
  left join public.orders ord on ord.id = n.order_id
  left join public.leads l on l.id = n.lead_id
  left join public.tasks t on t.id = n.task_id
  left join public.bug_reports b on b.id = n.bug_report_id
  left join public.projects pr on pr.id = n.project_id
  left join public.athletes a on a.id = n.athlete_id
  left join public.contacts ac on ac.id = a.contact_id
  where n.id = mention_email_details.note_id;
$$;

-- The email sender reads each email's details; a mention's come from mention_email_details.
create or replace function public.claim_due_emails(secret text, batch integer default 20)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  settings public.email_settings;
  emails jsonb;
begin
  if secret is null or secret is distinct from
     (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'email_sender_secret') then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  update public.email_outbox o set status = 'pending'
  where o.status = 'sending' and o.claimed_at < now() - interval '10 minutes';

  select * into settings from public.email_settings;
  if settings.mode = 'off' or settings.paused then
    return jsonb_build_object('settings', to_jsonb(settings), 'emails', '[]'::jsonb);
  end if;

  with due as (
    select o.id from public.email_outbox o
    where o.status = 'pending' and o.send_after <= now()
    order by o.send_after
    limit least(greatest(batch, 1), 50)
    for update skip locked
  ), claimed as (
    update public.email_outbox o
    set status = 'sending', claimed_at = now(), attempts = o.attempts + 1
    from due where o.id = due.id
    returning o.*
  )
  select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('details',
           case when c.sample then private.sample_email_details(c.kind, c.recipient_id)
                when c.kind = 'note_mention' then private.mention_email_details(c.note_id, c.recipient_id)
                when c.lead_id is not null then private.lead_email_details(c.lead_id, c.recipient_id)
                when c.task_id is not null then private.task_email_details(c.task_id, c.recipient_id, c.note_id)
                when c.project_id is not null then private.project_email_details(c.project_id, c.recipient_id, c.note_id)
                when c.meeting_id is not null then private.meeting_email_details(c.meeting_id, c.recipient_id)
                when c.bug_report_id is not null then private.bug_email_details(c.bug_report_id, c.note_id, c.recipient_id)
                when c.kind in ('order_note_from_factory', 'order_note_from_admin')
                  then private.order_note_email_details(c.note_id, c.recipient_id, c.contact_id)
                when c.kind = 'job_sheet_added' then private.job_sheet_email_details(c.order_id, c.recipient_id)
                when c.note_id is not null then private.note_email_details(c.note_id, c.recipient_id)
                else private.email_details(c.order_id, c.order_request_id, c.recipient_id, c.contact_id) end)), '[]'::jsonb)
  into emails from claimed c;

  return jsonb_build_object('settings', to_jsonb(settings), 'emails', emails);
end;
$function$;
