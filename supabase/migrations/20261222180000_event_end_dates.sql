-- Events can last more than one day: event_date is the day it starts, end_date its last day (empty for a one-day
-- event). How many days it lasts isn't stored; the app works it out from the two.
alter table public.events add column end_date date;
alter table public.events add constraint events_end_date_check check (end_date >= event_date);
comment on column public.events.event_date is 'The day the event starts.';
comment on column public.events.end_date is 'The event''s last day; empty for a one-day event.';

-- The admins' "New event to check" email gives both dates and the number of days.
create or replace function private.event_email_details(event_id uuid, recipient_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'event_id', e.id,
    'event_name', e.name,
    'event_date', to_char(e.event_date, 'FMMon FMDD, YYYY')
      || case when e.end_date > e.event_date
           then format(' to %s (%s days)', to_char(e.end_date, 'FMMon FMDD, YYYY'), e.end_date - e.event_date + 1) else '' end,
    'event_place', nullif(concat_ws(', ', e.state, e.country), ''),
    'added_by', coalesce(nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email),
    'added_by_role', initcap(p.role),
    -- A club's organizations, so admins know who it is.
    'organization_name', case when p.role = 'club' then
      (select string_agg(o.name, ', ' order by o.name) from public.organizations o
       where o.id = p.organization_id
          or o.id in (select oc.organization_id from public.organization_contacts oc where oc.contact_id = p.contact_id)) end,
    'first_name', (select r.first_name from public.profiles r where r.id = event_email_details.recipient_id))
  from public.events e
  left join public.profiles p on p.id = e.created_by
  where e.id = event_email_details.event_id;
$$;

-- The top search's results say when an event ends too.
create or replace function public.search_everything(query text, per_kind integer default 5)
returns table (kind text, id uuid, title text, detail jsonb, snippet text, rank integer)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  q text := btrim(coalesce(query, ''));
  -- The search as a LIKE pattern, with %, _ and \ taken literally.
  pat text;
  -- "#61" or "61": a task number.
  num bigint;
begin
  if length(q) < 2 and q !~ '^#?\d+$' then
    return;
  end if;
  pat := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  if q ~ '^#?\d{1,12}$' then
    num := ltrim(q, '#')::bigint;
  end if;

  return query
  with
  -- Notes that match, and the record each belongs to.
  note_hits as (
    select distinct on (n.target_kind, n.target_id) n.target_kind, n.target_id, n.text
    from (
      select
        case
          when nt.task_id is not null then 'task'
          when nt.project_id is not null then 'project'
          when nt.order_id is not null then 'order'
          when nt.organization_id is not null then 'organization'
          when nt.athlete_id is not null then 'athlete'
          when nt.contact_id is not null then 'contact'
          when nt.factory_id is not null then 'factory'
          when nt.lead_id is not null then 'lead'
        end as target_kind,
        coalesce(nt.task_id, nt.project_id, nt.order_id, nt.organization_id, nt.athlete_id, nt.contact_id, nt.factory_id, nt.lead_id) as target_id,
        private.plain_text(nt.body) as text,
        nt.created_at
      from public.notes nt
      where nt.bug_report_id is null and private.plain_text(nt.body) ilike pat
    ) n
    where n.target_kind is not null
    order by n.target_kind, n.target_id, n.created_at desc
  ),
  hits as (
    -- Tasks: by number, title, description or note.
    select 'task'::text as kind, t.id, t.title,
      jsonb_build_object('number', t.number, 'status', t.status, 'assignee', t.assignee_name, 'due', t.due_date, 'created', t.created_at) as detail,
      case
        when t.number = num then 0
        when t.title ilike q || '%' then 1
        when t.title ilike pat then 2
        else 3
      end as rank,
      case
        when t.number = num or t.title ilike pat then null
        when private.plain_text(t.description) ilike pat then private.snippet(private.plain_text(t.description), q)
        else private.snippet((select h.text from note_hits h where h.target_kind = 'task' and h.target_id = t.id), q)
      end as snippet,
      case when t.number = num or t.title ilike pat or private.plain_text(t.description) ilike pat then null else 'note' end as found_in
    from public.tasks t
    where t.number = num or t.title ilike pat or private.plain_text(t.description) ilike pat
      or t.id in (select h.target_id from note_hits h where h.target_kind = 'task')

    union all
    select 'project', p.id, p.name,
      jsonb_build_object('status', p.status, 'owner', p.owner_name, 'due', p.due_date, 'admins_only', p.admins_only, 'created', p.created_at),
      case when p.name ilike q || '%' then 1 when p.name ilike pat then 2 else 3 end,
      case
        when p.name ilike pat then null
        when private.plain_text(p.description) ilike pat then private.snippet(private.plain_text(p.description), q)
        else private.snippet((select h.text from note_hits h where h.target_kind = 'project' and h.target_id = p.id), q)
      end,
      case when p.name ilike pat or private.plain_text(p.description) ilike pat then null else 'note' end
    from public.projects p
    where p.name ilike pat or private.plain_text(p.description) ilike pat
      or p.id in (select h.target_id from note_hits h where h.target_kind = 'project')

    union all
    select 'order', o.id, o.margen_order_id,
      jsonb_build_object('organization', o.organization_name, 'status', o.order_status, 'production', o.production_status, 'archived', o.archived_at is not null, 'created', o.created_at),
      case when o.margen_order_id ilike q || '%' then 1 when o.margen_order_id ilike pat then 2 else 3 end,
      case
        when o.margen_order_id ilike pat then null
        when concat_ws(' ', o.factory_order_id, o.organization_name, o.race_name) ilike pat then null
        else private.snippet((select h.text from note_hits h where h.target_kind = 'order' and h.target_id = o.id), q)
      end,
      case when o.margen_order_id ilike pat or concat_ws(' ', o.factory_order_id, o.organization_name, o.race_name) ilike pat then null else 'note' end
    from public.orders o
    where o.margen_order_id ilike pat or concat_ws(' ', o.factory_order_id, o.organization_name, o.race_name) ilike pat
      or o.id in (select h.target_id from note_hits h where h.target_kind = 'order')

    union all
    select 'organization', g.id, g.name,
      jsonb_build_object('state', g.state, 'country', g.country),
      case when g.name ilike q || '%' then 1 when g.name ilike pat then 2 else 3 end,
      case when g.name ilike pat then null
        else private.snippet((select h.text from note_hits h where h.target_kind = 'organization' and h.target_id = g.id), q) end,
      case when g.name ilike pat then null else 'note' end
    from public.organizations g
    where g.name ilike pat or g.id in (select h.target_id from note_hits h where h.target_kind = 'organization')

    union all
    -- Contacts, except athletes (they come under Athletes).
    select 'contact', c.id, concat_ws(' ', c.first_name, c.last_name),
      jsonb_build_object('state', c.state, 'country', c.country, 'email', c.email),
      case when concat_ws(' ', c.first_name, c.last_name) ilike q || '%' or c.last_name ilike q || '%' then 1
        when concat_ws(' ', c.first_name, c.last_name, c.email) ilike pat then 2 else 3 end,
      case when concat_ws(' ', c.first_name, c.last_name, c.email) ilike pat then null
        else private.snippet((select h.text from note_hits h where h.target_kind = 'contact' and h.target_id = c.id), q) end,
      case when concat_ws(' ', c.first_name, c.last_name, c.email) ilike pat then null else 'note' end
    from public.contacts c
    where not exists (select 1 from public.athletes a where a.contact_id = c.id)
      and (concat_ws(' ', c.first_name, c.last_name, c.email) ilike pat
        or c.id in (select h.target_id from note_hits h where h.target_kind = 'contact'))

    union all
    select 'athlete', a.id, concat_ws(' ', c.first_name, c.last_name),
      jsonb_build_object('state', c.state, 'country', c.country),
      case when concat_ws(' ', c.first_name, c.last_name) ilike q || '%' or c.last_name ilike q || '%' then 1
        when concat_ws(' ', c.first_name, c.last_name) ilike pat then 2 else 3 end,
      case when concat_ws(' ', c.first_name, c.last_name) ilike pat then null
        else private.snippet((select h.text from note_hits h where h.target_kind = 'athlete' and h.target_id = a.id), q) end,
      case when concat_ws(' ', c.first_name, c.last_name) ilike pat then null else 'note' end
    from public.athletes a
    join public.contacts c on c.id = a.contact_id
    where concat_ws(' ', c.first_name, c.last_name) ilike pat
      or a.id in (select h.target_id from note_hits h where h.target_kind = 'athlete')

    union all
    select 'event', e.id, e.name,
      jsonb_build_object('date', e.event_date, 'end', e.end_date, 'state', e.state, 'country', e.country),
      case when e.name ilike q || '%' then 1 when e.name ilike pat then 2 else 3 end,
      null::text, null::text
    from public.events e
    where concat_ws(' ', e.name, e.state, e.country) ilike pat

    union all
    select 'lead', l.id, coalesce(nullif(concat_ws(' ', l.first_name, l.last_name), ''), l.organization_name),
      jsonb_build_object('organization', l.organization_name, 'status', l.status, 'country', l.country),
      case when concat_ws(' ', l.first_name, l.last_name) ilike q || '%' or l.organization_name ilike q || '%' then 1
        when concat_ws(' ', l.first_name, l.last_name, l.organization_name, l.email) ilike pat then 2 else 3 end,
      case
        when concat_ws(' ', l.first_name, l.last_name, l.organization_name, l.email) ilike pat then null
        when l.notes ilike pat then private.snippet(l.notes, q)
        else private.snippet((select h.text from note_hits h where h.target_kind = 'lead' and h.target_id = l.id), q)
      end,
      case when concat_ws(' ', l.first_name, l.last_name, l.organization_name, l.email) ilike pat or l.notes ilike pat then null else 'note' end
    from public.leads l
    where concat_ws(' ', l.first_name, l.last_name, l.organization_name, l.email, l.notes) ilike pat
      or l.id in (select h.target_id from note_hits h where h.target_kind = 'lead')

    union all
    select 'factory', f.id, f.name,
      jsonb_build_object('country', f.country),
      case when f.name ilike q || '%' then 1 when f.name ilike pat then 2 else 3 end,
      case when f.name ilike pat then null
        when f.description ilike pat then private.snippet(f.description, q)
        else private.snippet((select h.text from note_hits h where h.target_kind = 'factory' and h.target_id = f.id), q) end,
      case when f.name ilike pat or f.description ilike pat then null else 'note' end
    from public.factories f
    where f.name ilike pat or f.description ilike pat
      or f.id in (select h.target_id from note_hits h where h.target_kind = 'factory')
  ),
  ranked as (
    select h.*, row_number() over (partition by h.kind order by h.rank, lower(h.title)) as n
    from hits h
  )
  select r.kind, r.id, r.title, r.detail || jsonb_build_object('found_in', r.found_in), r.snippet, r.rank
  from ranked r
  where r.n <= greatest(1, least(per_kind, 50))
  order by r.kind, r.rank, lower(r.title);
end;
$$;
