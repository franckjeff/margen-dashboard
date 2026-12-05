-- Every organization's order and account counts, in one request, for the Organizations page.
--
-- The page used to ask for three computed columns per organization (organization_order_count, ..._open_order_count,
-- ..._account_count). Each is its own small query, run once per organization, and each run checks the access rules
-- again, so with 20,000 orders and 200 organizations the page took about 180 ms in the database. Counting all
-- organizations at once, grouped, takes under 10 ms.
--
-- Security invoker: the access rules apply as usual, so people count only the orders and accounts they can see (as
-- the computed columns did). Organizations with nothing to count aren't listed; the app shows 0 for them.
-- The old computed columns stay, for the app that's live until this change is pushed.

create function public.organization_counts()
returns table (organization_id uuid, order_count bigint, open_order_count bigint, account_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with orders as (
    select o.organization_id,
           count(*) as order_count,
           count(*) filter (where o.archived_at is null and o.order_status <> 'cancelled') as open_order_count
    from public.orders o
    where o.organization_id is not null
    group by o.organization_id
  ),
  accounts as (
    select p.organization_id, count(*) as account_count
    from public.profiles p
    where p.organization_id is not null
    group by p.organization_id
  )
  select coalesce(o.organization_id, a.organization_id),
         coalesce(o.order_count, 0),
         coalesce(o.open_order_count, 0),
         coalesce(a.account_count, 0)
  from orders o
  full join accounts a on a.organization_id = o.organization_id
$$;

revoke execute on function public.organization_counts() from public, anon;
grant execute on function public.organization_counts() to authenticated;
