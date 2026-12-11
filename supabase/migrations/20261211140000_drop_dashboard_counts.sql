-- The Dashboard's counters are gone. The admin's Orders by status now uses my_order_counts, which counts every
-- order for an admin, so dashboard_counts, which also counted contacts, links, leads and the rest, isn't needed.
drop function public.dashboard_counts();
