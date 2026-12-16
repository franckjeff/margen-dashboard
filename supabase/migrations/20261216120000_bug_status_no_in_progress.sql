-- Bug reports no longer have an In progress status: New, Waiting for reply, Fixed and Closed are enough. A report the
-- reporter reopens, or answers while it waits for their reply, goes back to New, since it needs looking at again.
update public.bug_reports set status = 'new' where status = 'in_progress';
alter table public.bug_reports drop constraint bug_reports_status_check;
alter table public.bug_reports add constraint bug_reports_status_check check (status in ('new', 'waiting', 'fixed', 'closed'));

create or replace function private.check_bug_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  reporter public.profiles;
begin
  if tg_op = 'INSERT' then
    new.reported_by := coalesce(auth.uid(), new.reported_by);
    select * into reporter from public.profiles p where p.id = new.reported_by;
    new.reporter_name := coalesce(nullif(btrim(coalesce(reporter.first_name, '') || ' ' || coalesce(reporter.last_name, '')), ''), reporter.email);
    new.reporter_role := reporter.role;
    new.status := 'new';
    new.resolution := null;
    new.fixed_in := null;
    new.created_at := now();
  else
    -- Someone who isn't an admin can only reopen their own report once it's fixed or closed, which puts it back to New.
    if auth.uid() is not null and not private.is_admin() and pg_trigger_depth() = 1
       and not (old.status in ('fixed', 'closed') and new.status = 'new'
                and (new.title, new.description, new.expected, new.page, new.app_version, new.user_agent, new.screen)
                    is not distinct from
                    (old.title, old.description, old.expected, old.page, old.app_version, old.user_agent, old.screen)) then
      raise exception 'You can only reopen your bug report once it''s fixed or closed.' using errcode = '42501';
    end if;
    new.reported_by := old.reported_by;
    new.reporter_name := old.reporter_name;
    new.reporter_role := old.reporter_role;
    new.created_at := old.created_at;
  end if;

  if new.status in ('fixed', 'closed') then
    new.resolution := btrim(new.resolution);
    new.fixed_in := nullif(btrim(coalesce(new.fixed_in, '')), '');
    new.closed_at := case when tg_op = 'UPDATE' and old.status in ('fixed', 'closed') then old.closed_at else now() end;
  else
    new.resolution := null;
    new.fixed_in := null;
    new.closed_at := null;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

create or replace function private.queue_bug_note_emails()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  report public.bug_reports;
  from_admin boolean;
begin
  if new.bug_report_id is null or new.admins_only then
    return null;
  end if;
  select * into report from public.bug_reports b where b.id = new.bug_report_id;
  from_admin := exists (select 1 from public.profiles p where p.id = new.created_by and p.role = 'admin');

  if from_admin and report.reported_by is distinct from new.created_by then
    if report.reported_by is not null then
      perform private.queue_bug_email('bug_note_from_admin', report.id, new.id, report.reported_by);
    end if;
    if report.status = 'new' then
      update public.bug_reports set status = 'waiting' where id = report.id;
    end if;
  elsif report.reported_by is not distinct from new.created_by then
    perform private.queue_bug_email_to_admins('bug_note_from_reporter', report.id, new.id);
    -- Their answer puts it back to New, for an admin to look at.
    if report.status = 'waiting' then
      update public.bug_reports set status = 'new' where id = report.id;
    end if;
  end if;
  return null;
end;
$function$;
