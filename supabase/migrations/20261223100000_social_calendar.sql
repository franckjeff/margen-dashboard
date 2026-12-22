-- The Social calendar: planning, reviewing and approving Instagram posts (admins and Marketing).
--
-- A slot is a date (and time) to post at; it holds up to five options, A to E, each a post of its own. Dates and times
-- are Hong Kong wall time, stored as they are, so everyone sees the same day.
-- Nobody writes to these tables directly: every change goes through a function below, which checks who is asking and
-- which move is allowed. Only admins who are people approve, ask for changes or choose a winner, never an automation
-- account. A post's version goes up with every change to what would be posted, so nobody approves or overwrites
-- something other than what they were looking at, and changing an approved post sends it back for approval.

create table public.social_slots (
  id uuid primary key default gen_random_uuid(),
  post_date date not null,
  post_time time,
  event_id uuid references public.events (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index social_slots_post_date_idx on public.social_slots (post_date);
create index social_slots_event_id_idx on public.social_slots (event_id);
create index social_slots_created_by_idx on public.social_slots (created_by);

create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.social_slots (id) on delete cascade,
  option text not null check (option in ('A', 'B', 'C', 'D', 'E')),
  type text not null default 'post' check (type in ('post', 'carousel', 'reel', 'story')),
  category text not null check (category in ('product', 'athlete', 'story', 'team', 'event', 'community', 'eco')),
  title text not null check (btrim(title) <> '' and length(title) <= 200),
  caption text,
  hashtags text,
  mentions text,
  product_name text check (length(product_name) <= 200),
  product_link text check (product_link ~* '^https://\S+$' and length(product_link) <= 1000),
  internal_notes text check (length(internal_notes) <= 5000),
  ratio text not null default '4:5' check (ratio in ('4:5', '1:1', '1.91:1', '9:16', 'original')),
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'approved', 'changes_requested', 'scheduled', 'posted', 'not_selected')),
  posted_link text check (posted_link ~* '^https://\S+$' and length(posted_link) <= 1000),
  posted_at timestamptz,
  version integer not null default 1,
  created_by uuid references public.profiles (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (slot_id, option)
);
create index social_posts_status_idx on public.social_posts (status);
create index social_posts_created_by_idx on public.social_posts (created_by);

-- One thumb up or down per person.
create table public.social_reactions (
  post_id uuid not null references public.social_posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  user_name text,
  reaction text not null check (reaction in ('up', 'down')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index social_reactions_user_id_idx on public.social_reactions (user_id);

-- Who may use the calendar, and who may decide.
create function private.can_use_social() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.my_role() in ('admin', 'marketing'), false);
$$;
create function private.can_approve_social() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.role = 'admin' and not p.automation and p.disabled_at is null);
$$;
revoke all on function private.can_use_social(), private.can_approve_social() from public, anon;
grant execute on function private.can_use_social(), private.can_approve_social() to authenticated;

alter table public.social_slots enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_reactions enable row level security;
revoke all on public.social_slots, public.social_posts, public.social_reactions from anon, authenticated;
grant select on public.social_slots, public.social_posts, public.social_reactions to authenticated;
create policy "Admins and Marketing read social slots" on public.social_slots
  for select to authenticated using ((select private.can_use_social()));
create policy "Admins and Marketing read social posts" on public.social_posts
  for select to authenticated using ((select private.can_use_social()));
create policy "Admins and Marketing read reactions" on public.social_reactions
  for select to authenticated using ((select private.can_use_social()));

create trigger read_only_while_viewing_as before insert or delete or update on public.social_slots
  for each statement execute function private.refuse_while_viewing_as();
create trigger read_only_while_viewing_as before insert or delete or update on public.social_posts
  for each statement execute function private.refuse_while_viewing_as();
create trigger read_only_while_viewing_as before insert or delete or update on public.social_reactions
  for each statement execute function private.refuse_while_viewing_as();

-- Notes, files, history and emails can be about a post.
alter table public.notes add column social_post_id uuid references public.social_posts (id) on delete cascade;
create index notes_social_post_id_idx on public.notes (social_post_id);
do $$
declare c text;
begin
  select conname into strict c from pg_constraint
  where conrelid = 'public.notes'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%num_nonnulls%';
  execute format('alter table public.notes drop constraint %I', c);
  select conname into strict c from pg_constraint
  where conrelid = 'public.files'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%num_nonnulls%';
  execute format('alter table public.files drop constraint %I', c);
  select conname into strict c from pg_constraint
  where conrelid = 'public.record_events'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%num_nonnulls%';
  execute format('alter table public.record_events drop constraint %I', c);
end $$;
alter table public.notes add constraint notes_one_subject check
  (num_nonnulls(contact_id, athlete_id, factory_id, organization_id, order_id, lead_id, task_id, bug_report_id, project_id, social_post_id) = 1);

alter table public.files add column social_post_id uuid references public.social_posts (id) on delete cascade;
-- A post's pictures in the order they're posted.
alter table public.files add column sort_order integer;
create index files_social_post_id_idx on public.files (social_post_id) where social_post_id is not null;
alter table public.files add constraint files_one_owner check
  (num_nonnulls(call_id, task_id, bug_report_id, item_id, athlete_id, social_post_id) = 1);

alter table public.record_events add column social_post_id uuid references public.social_posts (id) on delete cascade;
create index record_events_social_post_id_idx on public.record_events (social_post_id) where social_post_id is not null;
alter table public.record_events add constraint record_events_one_record check
  (num_nonnulls(lead_id, task_id, bug_report_id, project_id, social_post_id) = 1);

alter table public.email_outbox add column social_post_id uuid references public.social_posts (id) on delete cascade;
create index email_outbox_social_post_id_idx on public.email_outbox (social_post_id);
alter table public.email_outbox drop constraint email_outbox_kind_check;
alter table public.email_outbox add constraint email_outbox_kind_check check (kind in ('order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added', 'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled', 'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added', 'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention', 'event_added', 'social_submitted', 'social_decided', 'social_changes_requested', 'social_note_added'));

-- Admins already have full access to notes.
create policy "Marketing users read social post notes" on public.notes for select to authenticated
  using (social_post_id is not null and (select private.is_marketing()));
create policy "Marketing users add social post notes" on public.notes for insert to authenticated
  with check (social_post_id is not null and created_by = (select auth.uid()) and not admins_only and (select private.is_marketing()));
create policy "Marketing users delete their own social post notes" on public.notes for delete to authenticated
  using (social_post_id is not null and created_by = (select auth.uid()) and (select private.is_marketing()));
create policy "Admins and Marketing see social post files" on public.files for select to authenticated
  using (social_post_id is not null and (select private.can_use_social()));
create policy "Admins and Marketing add social post files" on public.files for insert to authenticated
  with check (social_post_id is not null and uploaded_by = (select auth.uid()) and (select private.can_use_social()));
create policy "Admins and Marketing remove social post files" on public.files for delete to authenticated
  using (social_post_id is not null and (select private.can_use_social()));
create policy "Admins and Marketing read social post history" on public.record_events for select to authenticated
  using (social_post_id is not null and (select private.can_use_social()));

-- What Instagram allows in the text that gets pasted: the caption, hashtags and tags together.
create function private.check_social_text() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  whole text := concat_ws(E'\n\n', nullif(btrim(new.caption), ''), nullif(btrim(new.hashtags), ''), nullif(btrim(new.mentions), ''));
begin
  if char_length(whole) > 2200 then
    raise exception 'The caption, hashtags and tags are % characters together: Instagram allows 2,200.', char_length(whole);
  end if;
  if regexp_count(whole, '#[^\s#@]') > 30 then
    raise exception 'There are % hashtags: Instagram allows 30.', regexp_count(whole, '#[^\s#@]');
  end if;
  if regexp_count(whole, '@[A-Za-z0-9_.]') > 20 then
    raise exception 'There are % @ tags: Instagram allows 20.', regexp_count(whole, '@[A-Za-z0-9_.]');
  end if;
  return new;
end;
$$;
create trigger social_posts_check_text before insert or update of caption, hashtags, mentions on public.social_posts
  for each row execute function private.check_social_text();

-- What would be posted changed: a new version, and an approved post waits for approval again.
create function private.social_content_changed(post uuid) returns void
language sql security definer set search_path = '' as $$
  update public.social_posts p
  set version = p.version + 1, updated_at = now(),
      status = case when p.status in ('approved', 'scheduled') then 'pending' else p.status end
  where p.id = social_content_changed.post;
$$;

-- Why a post can't be submitted or approved yet; null when it can.
create function private.social_not_ready(post uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p.type = 'reel' then 'A Reel needs a video, and videos can''t be added yet.'
    when n.files = 0 then 'Add a picture first.'
    when p.type in ('post', 'story') and n.files > 1 then 'This type of post has one picture: remove the others, or make it a Carousel.'
    when p.type = 'carousel' and n.files < 2 then 'A Carousel needs at least 2 pictures.'
  end
  from public.social_posts p,
    lateral (select count(*) files from public.files f where f.social_post_id = p.id) n
  where p.id = social_not_ready.post;
$$;

-- A post's pictures: at most 20, in order, and none added or removed once it's posted.
create function private.check_social_file() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  state text;
  held integer;
begin
  if new.social_post_id is null then return new; end if;
  select p.status into state from public.social_posts p where p.id = new.social_post_id for update;
  if state = 'posted' then
    raise exception 'This post is already on Instagram, so its pictures can''t change.';
  end if;
  if new.content_type not in ('image/jpeg', 'image/png', 'image/webp') then
    raise exception 'Only JPEG, PNG and WebP pictures can be added to a post.';
  end if;
  select count(*) into held from public.files f where f.social_post_id = new.social_post_id;
  if held >= 20 then
    raise exception 'A post has at most 20 pictures.';
  end if;
  select coalesce(max(f.sort_order), 0) + 1 into new.sort_order from public.files f where f.social_post_id = new.social_post_id;
  return new;
end;
$$;
create trigger files_check_social before insert on public.files for each row execute function private.check_social_file();

create function private.social_file_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Not found when the post itself is being deleted.
  if exists (select 1 from public.social_posts p where p.id = old.social_post_id and p.status = 'posted') then
    raise exception 'This post is already on Instagram, so its pictures can''t change.';
  end if;
  return old;
end;
$$;
create trigger files_check_social_removed before delete on public.files for each row
  when (old.social_post_id is not null) execute function private.social_file_removed();

-- One history line for pictures added or removed together (by the same person within 5 minutes).
create function private.log_social_pictures(post uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.record_events (social_post_id, action, changes, changed_by)
  select p.id, 'updated', '{"pictures": {}}', (select id from public.profiles where id = (select auth.uid()))
  from public.social_posts p
  where p.id = log_social_pictures.post
    and not exists (select 1 from public.record_events e
                    where e.social_post_id = p.id and e.changes ? 'pictures' and e.changed_by is not distinct from auth.uid()
                      and e.changed_at > now() - interval '5 minutes');
$$;

create function private.social_files_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post uuid := case when tg_op = 'DELETE' then old.social_post_id else new.social_post_id end;
begin
  if post is not null and exists (select 1 from public.social_posts p where p.id = post) then
    perform private.social_content_changed(post);
    perform private.log_social_pictures(post);
  end if;
  return null;
end;
$$;
create trigger files_social_changed after insert or delete on public.files
  for each row execute function private.social_files_changed();

-- A post's history.
create function private.log_social_post() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changes jsonb := '{}';
  was jsonb;
  is_now jsonb := to_jsonb(new);
  f text;
begin
  if tg_op = 'INSERT' then
    changes := jsonb_build_object('status', jsonb_build_object('to', new.status));
  else
    was := to_jsonb(old);
    foreach f in array array['status', 'type', 'category', 'title', 'caption', 'hashtags', 'mentions', 'ratio', 'product_name',
                             'product_link', 'internal_notes', 'posted_link'] loop
      continue when (was -> f) is not distinct from (is_now -> f);
      -- Long texts are only said to have changed.
      changes := changes || jsonb_build_object(f, case when f in ('caption', 'hashtags', 'internal_notes') then '{}'::jsonb
        else jsonb_build_object('from', was -> f, 'to', is_now -> f) end);
    end loop;
    if changes = '{}' then return null; end if;
  end if;
  insert into public.record_events (social_post_id, action, changes, changed_by)
  values (new.id, case when tg_op = 'INSERT' then 'created' else 'updated' end, changes,
          (select id from public.profiles where id = (select auth.uid())));
  return null;
end;
$$;
create trigger social_posts_history after insert or update on public.social_posts
  for each row execute function private.log_social_post();

create function private.log_social_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changes jsonb := '{}';
begin
  if new.post_date <> old.post_date then
    changes := changes || jsonb_build_object('post_date', jsonb_build_object('from', old.post_date, 'to', new.post_date));
  end if;
  if new.post_time is distinct from old.post_time then
    changes := changes || jsonb_build_object('post_time', jsonb_build_object('from', to_char(old.post_time, 'HH24:MI'), 'to', to_char(new.post_time, 'HH24:MI')));
  end if;
  if new.event_id is distinct from old.event_id then
    changes := changes || jsonb_build_object('event', jsonb_build_object(
      'from', (select e.name from public.events e where e.id = old.event_id), 'to', (select e.name from public.events e where e.id = new.event_id)));
  end if;
  if changes <> '{}' then
    insert into public.record_events (social_post_id, action, changes, changed_by)
    select p.id, 'updated', changes, (select id from public.profiles where id = (select auth.uid()))
    from public.social_posts p where p.slot_id = new.id;
  end if;
  return null;
end;
$$;
create trigger social_slots_history after update on public.social_slots
  for each row execute function private.log_social_slot();

-- Emails. Automation accounts never get any, and turned-off kinds are skipped, by the outbox's own triggers.
create function private.queue_social_email(kind text, post uuid, people uuid[], note uuid default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.email_outbox (kind, social_post_id, note_id, recipient_id, recipient_name, recipient_email, status, last_error, send_after)
  select queue_social_email.kind, queue_social_email.post, queue_social_email.note, p.id,
         nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
         nullif(lower(btrim(p.email)), ''),
         case when coalesce(btrim(p.email), '') = '' then 'skipped' else 'pending' end,
         case when coalesce(btrim(p.email), '') = '' then 'They have no email address.' end,
         -- Submitted: a moment for the slot's other options, which share one email.
         now() + case when queue_social_email.kind = 'social_submitted' then interval '2 minutes' else interval '0' end
  from public.profiles p
  where p.id = any (queue_social_email.people)
    and p.disabled_at is null
    and p.id is distinct from auth.uid()
    -- One waiting email per slot is enough: what it says is read when it's sent.
    and (queue_social_email.note is not null or not exists (
      select 1 from public.email_outbox o join public.social_posts sp on sp.id = o.social_post_id
      where o.kind = queue_social_email.kind and o.recipient_id = p.id and o.status = 'pending'
        and sp.slot_id = (select x.slot_id from public.social_posts x where x.id = queue_social_email.post)))
  on conflict do nothing;
$$;

create function private.queue_social_submitted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.queue_social_email('social_submitted', new.id, (select array_agg(p.id) from public.profiles p where p.role = 'admin'));
  return null;
end;
$$;
create trigger social_posts_queue_submitted after update of status on public.social_posts
  for each row when (new.status = 'pending' and old.status <> 'pending') execute function private.queue_social_submitted();

create function private.queue_social_note_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The note that asks for changes goes in its own email.
  if new.social_post_id is not null and coalesce(current_setting('margen.asking_for_changes', true), '') <> '1' then
    perform private.queue_social_email('social_note_added', new.social_post_id,
      (select array[p.created_by] from public.social_posts p where p.id = new.social_post_id), new.id);
  end if;
  return null;
end;
$$;
create trigger notes_queue_social_email after insert on public.notes
  for each row execute function private.queue_social_note_email();

create function private.social_email_details(post uuid, recipient_id uuid, note uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'social_post_id', p.id,
    'post_title', p.title,
    'post_date', to_char(s.post_date, 'Dy, Mon FMDD, YYYY') || coalesce(to_char(s.post_time, ', HH24:MI') || ' (Hong Kong time)', ''),
    'post_status', p.status,
    'created_by', p.created_by_name,
    'event_name', (select e.name from public.events e where e.id = s.event_id),
    -- Every option in the slot, when there are several.
    'post_options', (select case when count(*) > 1 then string_agg(format('Option %s: %s (%s)', o.option, o.title,
        case o.status when 'pending' then 'Pending approval' when 'not_selected' then 'Not selected'
          when 'changes_requested' then 'Changes requested' else initcap(o.status) end), E'\n' order by o.option) end
      from public.social_posts o where o.slot_id = p.slot_id),
    'body', n.body,
    'written_by', n.author_name,
    'first_name', (select r.first_name from public.profiles r where r.id = social_email_details.recipient_id))
  from public.social_posts p
  join public.social_slots s on s.id = p.slot_id
  left join public.notes n on n.id = social_email_details.note
  where p.id = social_email_details.post;
$$;

revoke all on function private.check_social_text(), private.social_content_changed(uuid), private.social_not_ready(uuid),
  private.check_social_file(), private.social_file_removed(), private.log_social_pictures(uuid), private.social_files_changed(),
  private.log_social_post(), private.log_social_slot(), private.queue_social_email(text, uuid, uuid[], uuid),
  private.queue_social_submitted(), private.queue_social_note_email(), private.social_email_details(uuid, uuid, uuid)
  from public, anon, authenticated;

-- Existing functions, which now know about posts too.
create or replace function private.email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_assigned', 'order_shipped', 'order_request', 'quote_request', 'athlete_note_added',
               'order_note_from_factory', 'order_note_from_admin', 'task_assigned', 'task_done', 'task_note_added',
               'meeting_proposed', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled',
               'bug_reported', 'bug_note_from_admin', 'bug_note_from_reporter', 'bug_closed', 'job_sheet_added',
               'project_owner', 'project_delegate', 'project_due_soon', 'project_note_added', 'note_mention',
               'event_added',
               'social_submitted', 'social_decided', 'social_changes_requested', 'social_note_added'];
$$;

create or replace function private.admin_email_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['order_request', 'quote_request', 'athlete_note_added', 'order_note_from_factory', 'task_assigned',
               'task_done', 'task_note_added', 'bug_reported', 'bug_note_from_reporter', 'job_sheet_added', 'event_added', 'social_submitted'];
$$;

create or replace function private.file_path(f public.files)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
      when f.athlete_id is not null then 'athletes/' || f.athlete_id || '/photo-' || f.photo_size || '-' || f.id
      when f.social_post_id is not null then 'social/' || f.social_post_id || '/' || f.id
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

create or replace function private.may_mention(person uuid, subject text, subject_id uuid, admins_only boolean default false)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.profiles p
    where p.id = person and p.disabled_at is null and p.role in ('admin', 'marketing', 'designer')
      and (
        p.role = 'admin'
        or (not admins_only
            and not (subject = 'project_id' and subject_id in (select private.admins_only_projects()))
            and not (subject = 'task_id' and subject_id in (select private.admins_only_tasks()))
            and (
              (p.role = 'marketing' and subject in ('project_id', 'task_id', 'athlete_id', 'social_post_id'))
              or (p.role = 'designer' and subject = 'task_id'
                  and exists (select 1 from public.tasks t where t.id = subject_id and t.assignee_id = person))
              or (subject = 'bug_report_id'
                  and exists (select 1 from public.bug_reports b where b.id = subject_id and b.reported_by = person))
            ))
      )
  );
$function$;

create or replace function public.mentionable_people(subject text, subject_id uuid, admins_only boolean default false)
returns table (id uuid, name text, role text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email), p.role
  from public.profiles p
  where subject in ('contact_id', 'athlete_id', 'factory_id', 'organization_id', 'order_id', 'lead_id', 'task_id', 'bug_report_id', 'project_id', 'social_post_id')
    and (select private.my_role()) in ('admin', 'marketing', 'designer')
    and p.id is distinct from (select auth.uid())
    and private.may_mention(p.id, subject, subject_id, coalesce(admins_only, false))
  order by 2;
$$;

create or replace function public.mention_in_note(note_id uuid, people uuid[])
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
    ('bug_report_id', n.bug_report_id), ('project_id', n.project_id),
    ('social_post_id', n.social_post_id)) s(k, v)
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

create or replace function private.mention_email_details(note_id uuid, recipient_id uuid)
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
                       when n.social_post_id is not null then 'social post'
                       else 'athlete' end,
    'where_name', coalesce(btrim(c.first_name || ' ' || c.last_name), o.name, f.name, ord.margen_order_id,
                           btrim(l.first_name || ' ' || l.last_name), t.title, b.title, pr.name, sp.title, btrim(ac.first_name || ' ' || ac.last_name)),
    'path', case when n.contact_id is not null then 'contacts/' || n.contact_id when n.organization_id is not null then 'organizations/' || n.organization_id
                 when n.factory_id is not null then 'factories/' || n.factory_id when n.order_id is not null then 'customs/' || n.order_id
                 when n.lead_id is not null then 'leads/' || n.lead_id when n.task_id is not null then 'tasks/' || n.task_id
                 when n.bug_report_id is not null then 'bugs/' || n.bug_report_id when n.project_id is not null then 'projects/' || n.project_id
                 when n.social_post_id is not null then 'social/' || n.social_post_id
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
  left join public.social_posts sp on sp.id = n.social_post_id
  left join public.athletes a on a.id = n.athlete_id
  left join public.contacts ac on ac.id = a.contact_id
  where n.id = mention_email_details.note_id;
$$;

create or replace function public.claim_due_emails(secret text, batch integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
                when c.social_post_id is not null then private.social_email_details(c.social_post_id, c.recipient_id, c.note_id)
                when c.kind = 'event_added' then private.event_email_details(c.event_id, c.recipient_id)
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
$$;

-- Adds a post, adds an option to a slot (slot_id), or changes a post (post_id, with the version it was opened at).
-- The date, time and event belong to the slot, so changing them moves all its options.
create function public.save_social_post(details jsonb, post_id uuid default null, slot_id uuid default null, expected_version integer default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  p public.social_posts;
  s public.social_slots;
  letter text;
  saved uuid;
  content_changed boolean;
begin
  if not private.can_use_social() then
    raise exception 'Only admins and Marketing plan posts.' using errcode = '42501';
  end if;

  if save_social_post.post_id is null then
    if save_social_post.slot_id is null then
      if nullif(details ->> 'post_date', '') is null then raise exception 'Choose a date.'; end if;
      insert into public.social_slots (post_date, post_time, event_id, created_by)
      values ((details ->> 'post_date')::date, nullif(details ->> 'post_time', '')::time, nullif(details ->> 'event_id', '')::uuid, auth.uid())
      returning * into s;
      letter := 'A';
    else
      select * into s from public.social_slots x where x.id = save_social_post.slot_id for update;
      if s.id is null then raise exception 'That post no longer exists.'; end if;
      select l into letter from unnest(array['A', 'B', 'C', 'D', 'E']) l
      where l not in (select o.option from public.social_posts o where o.slot_id = s.id) order by l limit 1;
      if letter is null then raise exception 'A slot has at most 5 options.'; end if;
    end if;
    insert into public.social_posts (slot_id, option, type, category, title, caption, hashtags, mentions, product_name, product_link,
                                     internal_notes, ratio, created_by, created_by_name)
    values (s.id, letter, details ->> 'type', details ->> 'category', btrim(details ->> 'title'), nullif(btrim(details ->> 'caption'), ''),
            nullif(btrim(details ->> 'hashtags'), ''), nullif(btrim(details ->> 'mentions'), ''), nullif(btrim(details ->> 'product_name'), ''),
            nullif(btrim(details ->> 'product_link'), ''), nullif(btrim(details ->> 'internal_notes'), ''), details ->> 'ratio',
            auth.uid(), private.profile_name(auth.uid()))
    returning id into saved;
    return saved;
  end if;

  select x.* into s from public.social_slots x join public.social_posts y on y.slot_id = x.id
  where y.id = save_social_post.post_id for update of x;
  select * into p from public.social_posts x where x.id = save_social_post.post_id for update;
  if p.id is null then raise exception 'That post no longer exists.'; end if;
  if p.version is distinct from expected_version then
    raise exception 'Someone changed this post since you opened it. Copy what you need, then open it again.' using errcode = 'P0002';
  end if;
  if p.status = 'posted' then raise exception 'This post is already on Instagram, so it can''t change.'; end if;

  if nullif(details ->> 'post_date', '') is null then raise exception 'Choose a date.'; end if;
  if (details ->> 'post_date')::date <> s.post_date
     and exists (select 1 from public.social_posts o where o.slot_id = s.id and o.status = 'posted') then
    raise exception 'Another option in this slot is already on Instagram, so its date can''t change.';
  end if;

  content_changed := (p.type, p.ratio, coalesce(p.caption, ''), coalesce(p.hashtags, ''), coalesce(p.mentions, '')) is distinct from
    (details ->> 'type', details ->> 'ratio', coalesce(btrim(details ->> 'caption'), ''), coalesce(btrim(details ->> 'hashtags'), ''),
     coalesce(btrim(details ->> 'mentions'), ''));
  update public.social_posts x
  set type = details ->> 'type', category = details ->> 'category', title = btrim(details ->> 'title'),
      caption = nullif(btrim(details ->> 'caption'), ''), hashtags = nullif(btrim(details ->> 'hashtags'), ''),
      mentions = nullif(btrim(details ->> 'mentions'), ''), product_name = nullif(btrim(details ->> 'product_name'), ''),
      product_link = nullif(btrim(details ->> 'product_link'), ''), internal_notes = nullif(btrim(details ->> 'internal_notes'), ''),
      ratio = details ->> 'ratio', version = x.version + 1, updated_at = now(),
      status = case when content_changed and x.status in ('approved', 'scheduled') then 'pending' else x.status end
  where x.id = p.id;

  update public.social_slots x
  set post_date = (details ->> 'post_date')::date, post_time = nullif(details ->> 'post_time', '')::time, event_id = nullif(details ->> 'event_id', '')::uuid
  where x.id = s.id;
  -- What was approved was for that day: every approved option waits for approval again.
  if (details ->> 'post_date')::date <> s.post_date then
    perform private.social_content_changed(o.id) from public.social_posts o where o.slot_id = s.id;
  end if;
  return p.id;
end;
$$;

-- Puts a post's pictures in this order. The ids must be exactly the ones it has.
create function public.order_social_files(post_id uuid, file_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  state text;
  held uuid[];
begin
  if not private.can_use_social() then
    raise exception 'Only admins and Marketing plan posts.' using errcode = '42501';
  end if;
  if private.viewing_as() then
    raise exception 'You''re viewing as someone else, which is read only: nothing can be changed.' using errcode = '42501';
  end if;
  select p.status into state from public.social_posts p where p.id = order_social_files.post_id for update;
  if state is null then raise exception 'That post no longer exists.'; end if;
  if state = 'posted' then raise exception 'This post is already on Instagram, so its pictures can''t change.'; end if;
  select coalesce(array_agg(f.id order by f.sort_order, f.created_at), '{}') into held from public.files f where f.social_post_id = order_social_files.post_id;
  if held = file_ids then return; end if;
  if cardinality(held) <> cardinality(file_ids) or not (held @> file_ids and held <@ file_ids) then
    raise exception 'This post''s pictures changed since you opened it. Open it again.';
  end if;
  update public.files f set sort_order = o.at
  from unnest(file_ids) with ordinality o(id, at)
  where f.id = o.id;
  perform private.social_content_changed(order_social_files.post_id);
  perform private.log_social_pictures(order_social_files.post_id);
end;
$$;

-- Moves a post on. Editors submit, bring back, schedule and mark posted; only an admin who is a person approves or
-- asks for changes, and only for the version they were looking at.
create function public.set_social_status(post_id uuid, new_status text, expected_version integer, note text default null, link text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.social_posts;
  problem text;
  note_id uuid;
begin
  if not private.can_use_social() then
    raise exception 'Only admins and Marketing plan posts.' using errcode = '42501';
  end if;
  if new_status in ('approved', 'changes_requested', 'not_selected') and not private.can_approve_social()
     -- Taking back "Scheduled" isn't an approval.
     and not (new_status = 'approved' and exists (select 1 from public.social_posts x where x.id = set_social_status.post_id and x.status = 'scheduled')) then
    raise exception 'Only an admin can approve a post or ask for changes.' using errcode = '42501';
  end if;
  -- The slot too, so two decisions on it can't cross.
  perform 1 from public.social_slots s join public.social_posts x on x.slot_id = s.id where x.id = set_social_status.post_id for update of s;
  select * into p from public.social_posts x where x.id = set_social_status.post_id for update;
  if p.id is null then raise exception 'That post no longer exists.'; end if;
  if p.version is distinct from expected_version then
    raise exception 'Someone changed this post since you opened it. Look at it again first.' using errcode = 'P0002';
  end if;
  if not ((p.status, new_status) in (('draft', 'pending'), ('changes_requested', 'pending'), ('pending', 'approved'),
      ('pending', 'changes_requested'), ('not_selected', 'draft'), ('approved', 'scheduled'), ('approved', 'posted'),
      ('scheduled', 'posted'), ('scheduled', 'approved'))) then
    raise exception 'A post can''t go from % to %.', replace(p.status, '_', ' '), replace(new_status, '_', ' ');
  end if;
  if new_status = 'pending' or (p.status = 'pending' and new_status = 'approved') then
    problem := private.social_not_ready(p.id);
    if problem is not null then raise exception '%', problem; end if;
  end if;
  if p.status = 'pending' and new_status = 'approved' and exists (
      select 1 from public.social_posts o where o.slot_id = p.slot_id and o.id <> p.id and o.status in ('draft', 'pending', 'changes_requested')) then
    raise exception 'This slot has several options: choose the winner instead.';
  end if;
  if new_status = 'changes_requested' then
    if coalesce(btrim(note), '') = '' then raise exception 'Say what needs to change.'; end if;
    perform set_config('margen.asking_for_changes', '1', true);
    insert into public.notes (social_post_id, body, created_by) values (p.id, btrim(note), auth.uid()) returning id into note_id;
    perform set_config('margen.asking_for_changes', '', true);
  end if;

  update public.social_posts x
  set status = new_status, updated_at = now(),
      posted_link = case when new_status = 'posted' then nullif(btrim(link), '') else x.posted_link end,
      posted_at = case when new_status = 'posted' then now() else x.posted_at end
  where x.id = p.id;

  if new_status = 'changes_requested' then
    perform private.queue_social_email('social_changes_requested', p.id, array[p.created_by], note_id);
  elsif p.status = 'pending' and new_status = 'approved' then
    perform private.queue_social_email('social_decided', p.id, array[p.created_by]);
  end if;
end;
$$;

-- Chooses a slot's winner, or winners: they're approved and the other options aren't selected, all at once. versions
-- holds the version of each winner as the admin saw it. Options already scheduled or posted stay as they are.
create function public.choose_social_posts(slot_id uuid, winners uuid[], versions integer[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  w record;
  p public.social_posts;
  problem text;
  authors uuid[];
begin
  if not private.can_approve_social() then
    raise exception 'Only an admin can choose the winner.' using errcode = '42501';
  end if;
  if coalesce(cardinality(winners), 0) = 0 or cardinality(winners) <> coalesce(cardinality(versions), 0) then
    raise exception 'Choose at least one option.';
  end if;
  perform 1 from public.social_slots s where s.id = choose_social_posts.slot_id for update;
  perform 1 from public.social_posts x where x.slot_id = choose_social_posts.slot_id for update;
  for w in select * from unnest(winners, versions) t(id, version) loop
    select * into p from public.social_posts x where x.id = w.id and x.slot_id = choose_social_posts.slot_id;
    if p.id is null then raise exception 'That option no longer exists.'; end if;
    if p.version is distinct from w.version then
      raise exception 'Someone changed option % since you opened it. Look at it again first.', p.option using errcode = 'P0002';
    end if;
    if p.status not in ('pending', 'approved') then
      raise exception 'Option % isn''t waiting for approval.', p.option;
    end if;
    problem := private.social_not_ready(p.id);
    if problem is not null then raise exception 'Option %: %', p.option, problem; end if;
  end loop;

  with changed as (
    update public.social_posts x
    set status = case when x.id = any (winners) then 'approved' else 'not_selected' end, updated_at = now()
    where x.slot_id = choose_social_posts.slot_id
      and ((x.id = any (winners) and x.status = 'pending')
           or (not x.id = any (winners) and x.status in ('draft', 'pending', 'changes_requested', 'approved')))
    returning x.created_by
  )
  select array_agg(distinct c.created_by) into authors from changed c;
  perform private.queue_social_email('social_decided', winners[1], authors);
end;
$$;

create function public.delete_social_post(post_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  slot uuid;
begin
  if not private.can_use_social() then
    raise exception 'Only admins and Marketing plan posts.' using errcode = '42501';
  end if;
  delete from public.social_posts p where p.id = delete_social_post.post_id returning p.slot_id into slot;
  if slot is null then raise exception 'That post no longer exists.'; end if;
  delete from public.social_slots s where s.id = slot and not exists (select 1 from public.social_posts p where p.slot_id = slot);
end;
$$;

-- A thumb up or down; null takes it back.
create function public.react_to_social_post(post_id uuid, reaction text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_use_social() then
    raise exception 'Only admins and Marketing plan posts.' using errcode = '42501';
  end if;
  if react_to_social_post.reaction is null then
    delete from public.social_reactions r where r.post_id = react_to_social_post.post_id and r.user_id = auth.uid();
  else
    insert into public.social_reactions as r (post_id, user_id, user_name, reaction)
    values (react_to_social_post.post_id, auth.uid(), private.profile_name(auth.uid()), react_to_social_post.reaction)
    on conflict on constraint social_reactions_pkey do update set reaction = excluded.reaction, user_name = excluded.user_name, created_at = now();
  end if;
end;
$$;

revoke all on function public.save_social_post(jsonb, uuid, uuid, integer), public.order_social_files(uuid, uuid[]),
  public.set_social_status(uuid, text, integer, text, text), public.choose_social_posts(uuid, uuid[], integer[]),
  public.delete_social_post(uuid), public.react_to_social_post(uuid, text) from public, anon;
grant execute on function public.save_social_post(jsonb, uuid, uuid, integer), public.order_social_files(uuid, uuid[]),
  public.set_social_status(uuid, text, integer, text, text), public.choose_social_posts(uuid, uuid[], integer[]),
  public.delete_social_post(uuid), public.react_to_social_post(uuid, text) to authenticated;
