-- Bug and suggestion numbers: every report gets a short number (1, 2, 3…), as tasks have, so a link reads /bugs/21
-- rather than a long ID. The ones there are now are numbered in the order they were sent, bugs and suggestions
-- together. A report keeps its number; old links keep working.
--
-- To undo: supabase/rollbacks/20261230120000_bug_numbers_rollback.sql.

alter table public.bug_reports add column number bigint;
create sequence public.bug_reports_number_seq owned by public.bug_reports.number;
-- Numbering them isn't a change to the reports: no history, no emails, and "updated" stays as it was.
alter table public.bug_reports disable trigger user;
update public.bug_reports b set number = x.n
from (select id, row_number() over (order by created_at, id) as n from public.bug_reports) x
where x.id = b.id;
alter table public.bug_reports enable trigger user;
select setval('public.bug_reports_number_seq', coalesce((select max(number) from public.bug_reports), 0) + 1, false);
alter table public.bug_reports alter column number set default nextval('public.bug_reports_number_seq');
alter table public.bug_reports alter column number set not null;
alter table public.bug_reports add constraint bug_reports_number_key unique (number);
grant usage on sequence public.bug_reports_number_seq to authenticated;

-- A report's number never changes.
create function private.keep_bug_number() returns trigger language plpgsql set search_path = '' as $$
begin
  new.number := old.number;
  return new;
end;
$$;
create trigger bug_reports_keep_number before update of number on public.bug_reports
  for each row execute function private.keep_bug_number();

-- Its emails link to it by its number.
create or replace function private.bug_email_details(bug_report_id uuid, note_id uuid, recipient_id uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'bug_report_id', b.id,
    'bug_number', b.number,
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

-- So do the emails to people tagged with @ in a note, for reports and tasks.
create or replace function private.mention_email_details(note_id uuid, recipient_id uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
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
                 when n.lead_id is not null then 'leads/' || n.lead_id when n.task_id is not null then 'tasks/' || t.number
                 when n.bug_report_id is not null then 'bugs/' || b.number when n.project_id is not null then 'projects/' || n.project_id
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
$function$;

notify pgrst, 'reload schema';
