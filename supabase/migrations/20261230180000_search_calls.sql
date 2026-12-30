-- The search at the top of every page also finds calls, by title or topic. It runs under the person's own access rules,
-- so only those who see calls (admins and Marketing) find them.
do $do$
declare
  def text := replace(pg_get_functiondef('public.search_everything(text,integer)'::regprocedure), chr(13), '');
  anchor text := $a$      or f.id in (select h.target_id from note_hits h where h.target_kind = 'factory')
$a$;
  calls text := $c$
    union all
    -- Calls: by title or topic.
    select 'call', k.id, k.title,
      jsonb_build_object('topic', k.topic, 'at', k.scheduled_at, 'status', k.status),
      case when k.title ilike q || '%' then 1 when k.title ilike pat then 2 else 3 end,
      null::text, null::text
    from public.calls k
    where k.title ilike pat or k.topic ilike pat
$c$;
begin
  if (length(def) - length(replace(def, anchor, ''))) <> length(anchor) or position('public.calls k' in def) > 0 then
    raise exception 'search_everything isn''t the function this change expects.';
  end if;
  execute replace(def, anchor, anchor || calls);
end;
$do$;
