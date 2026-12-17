-- Feature suggestions: sent from Bug reports with "Suggest a feature", next to "Report a bug", and followed the same way
-- (statuses, notes, emails). A report is a bug or a suggestion; admins can switch it, the person who sent it can't.

alter table public.bug_reports add column kind text not null default 'bug';
alter table public.bug_reports add constraint bug_reports_kind_check check (kind in ('bug', 'feature'));
grant insert (kind), update (kind) on public.bug_reports to authenticated;

create or replace function private.check_bug_report()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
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
                and (new.title, new.description, new.expected, new.page, new.app_version, new.user_agent, new.screen, new.kind)
                    is not distinct from
                    (old.title, old.description, old.expected, old.page, old.app_version, old.user_agent, old.screen, old.kind)) then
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

create or replace function private.bug_email_details(bug_report_id uuid, note_id uuid, recipient_id uuid)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select jsonb_build_object(
    'bug_report_id', b.id,
    'bug_title', b.title,
    'bug_kind', b.kind,
    'bug_status', b.status,
    'description', b.description,
    'page', b.page,
    'reporter_name', b.reporter_name,
    'reporter_role', b.reporter_role,
    'resolution', b.resolution,
    'fixed_in', b.fixed_in,
    'body', n.body,
    'written_by', n.author_name,
    'first_name', (select p.first_name from public.profiles p where p.id = bug_email_details.recipient_id))
  from public.bug_reports b
  left join public.notes n on n.id = bug_email_details.note_id
  where b.id = bug_email_details.bug_report_id;
$function$;
