-- Undoes 20261230180000_search_calls.sql: the search as it was, without calls.
do $do$
declare
  def text := replace(pg_get_functiondef('public.search_everything(text,integer)'::regprocedure), chr(13), '');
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
  if position(calls in def) = 0 then raise exception 'search_everything isn''t the function this change expects.'; end if;
  execute replace(def, calls, '');
end;
$do$;
