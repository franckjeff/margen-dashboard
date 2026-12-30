import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { OPEN_ORDER_STATUSES, type OrderList } from "../lib/constants";
import type { Tables } from "../lib/database.types";
import { DbError, supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";
import { allRows, likeText, orderListFilter } from "./shared";

// Orders: one, the lists, reports, history, lines, requests, counts and saved prices.

// Only the order page fetches the delivery details (useOrder), so lists and reports don't have them.
type DeliveryField = Extract<keyof Tables<"orders">, `delivery_${string}`>;

// Only an order's own page reads these and the delivery details.
type PageField = DeliveryField | "delivery_from_organization" | "sent_to_factory_at" | "needed_by" | "event_id" | "race_date" | "race_name" | "onedrive_path" | "onedrive_folder_id";

export type Order = Omit<Tables<"orders">, "created_at" | PageField> &
  Partial<Pick<Tables<"orders">, PageField>> & {
  created_at: string;
  // currency: what the organization's orders are priced in today (see the currencies migration).
  organization: { id: string; name: string; currency?: string } | null;
  factory: { id: string; name: string } | null;
  pieces: number;
  // Whether the organization's default contact has an email, so they're told when the order ships.
  has_contact_email: boolean;
};
export type OrderLine = Pick<Tables<"order_items">, "id" | "order_id" | "item_id" | "size" | "quantity" | "custom_name">;

export type OrderEvent = Pick<Tables<"order_events">, "id" | "order_id" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};

// An order's columns, with the linked organization's and factory's names, from orders or the order_list view (where
// order_has_contact_email is a column). The client's types don't know the database's computed column
// (has_contact_email on orders), so the orders queries type their rows themselves.
// An order's columns without has_contact_email, which the database works out one order at a time: reports leave it out.
const ORDER_REPORT_COLUMNS =
  "id, margen_order_id, factory_order_id, order_status, organization_id, organization_name, factory_id, estimated_ship_date, actual_ship_date, shipping_method, tracking_number, archived_at, created_at, organization:organizations(id, name, currency), factory:factories(id, name), pieces, addon_ids";
const ORDER_COLUMNS = `${ORDER_REPORT_COLUMNS}, has_contact_email:order_has_contact_email`;

// What the lists show an order as: with the delivery details it needs before it can be sent to a factory, so they can say
// whether it's ready (see readiness.ts).
const ORDER_LIST_COLUMNS = `${ORDER_COLUMNS}, delivery_name, delivery_phone, delivery_address_line1, delivery_city, delivery_country`;

// Where an order goes. Only its page reads them all: the lists read the ones above, reports none.
const DELIVERY_COLUMNS =
  "delivery_name, delivery_phone, delivery_address_line1, delivery_address_line2, delivery_city, delivery_state, delivery_postal_code, delivery_country, delivery_note, delivery_from_organization";

// When the order went to its factory, when the club needs it, and the race it's for, for the order's page.
const RACE_COLUMNS = "sent_to_factory_at, needed_by, event_id, race_date, race_name";

// One order, for its page, with its delivery details; null when it doesn't exist or the user can't see it.
export function useOrder(id: string) {
  return useQuery({
    queryKey: keys.order(id),
    queryFn: async (): Promise<Order | null> =>
      unwrap(await supabase.from("orders").select(`${ORDER_COLUMNS}, ${DELIVERY_COLUMNS}, ${RACE_COLUMNS}`).eq("id", id).maybeSingle().overrideTypes<Order | null, { merge: false }>()),
  });
}

// An organization's or a factory's orders, newest first.
// openOnly: without the shipped, cancelled and archived ones, for a factory with many.
export function useOrdersOf(column: "organization_id" | "factory_id", id: string, openOnly = false) {
  return useQuery({
    queryKey: keys.ordersOf(column, id, openOnly),
    queryFn: async (): Promise<Order[]> =>
      allRows((from, to) => {
        const own = supabase.from("orders").select(ORDER_LIST_COLUMNS).eq(column, id);
        return (openOnly ? own.is("archived_at", null).in("order_status", OPEN_ORDER_STATUSES) : own)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to)
          .overrideTypes<Order[], { merge: false }>();
      }),
  });
}

// Every open order the signed-in user sees (all for admins, their own for factories and clubs), newest first, with when
// it's needed: for their Dashboard.
export function useCurrentOrders(enabled = true) {
  return useQuery({
    queryKey: keys.currentOrders,
    enabled,
    queryFn: async () =>
      allRows((from, to) =>
        supabase
          .from("orders")
          .select(`${ORDER_LIST_COLUMNS}, needed_by`)
          .is("archived_at", null)
          .in("order_status", OPEN_ORDER_STATUSES)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to)
          .overrideTypes<(Order & { needed_by: string | null })[], { merge: false }>(),
      ),
  });
}

// The columns an order list can be sorted by (see SortHeader), and what the database sorts each one by (columns of
// the order_list view, see the order_list_view migration). With none chosen, the list is newest first.
const ORDER_SORTS = {
  id: "sort_id",
  factory_order: "sort_factory_order",
  organization: "sort_organization",
  factory: "sort_factory",
  status: "sort_status",
  ship: "estimated_ship_date",
  pieces: "pieces",
  archived: "archived_at",
} as const;
export type OrderSort = { column: string; descending: boolean };
const ORDER_LIST_PAGE = 100;

// A list's last order loaded, and its value in the column the list is sorted by.
type ListKey = OrderKey & { sort_value?: string | number | null };

// The orders that come after it on a list sorted by the column: empty values last either way, then newest first.
function listAfter(last: ListKey, column: string | undefined, descending: boolean) {
  if (!column) return after(last);
  const value = last.sort_value;
  if (value === null || value === undefined) return `and(${column}.is.null,or(${after(last)}))`;
  const v = quoted(String(value));
  return `${column}.${descending ? "lt" : "gt"}.${v},${column}.is.null,and(${column}.eq.${v},or(${after(last)}))`;
}

// One order list, searched and sorted by the database and loaded 100 orders at a time (fetchNextPage for more).
// Each next page asks for the orders after the last one loaded, rather than skipping the ones before, so a page
// deep in the list costs no more than the first. The first page also says how many orders match, for "Show more".
// While a new search or sort loads, the list keeps showing the previous one.
// factoryId: only that factory's orders ("" for every order).
export function useOrderList(list: OrderList | "archived-orders", search: string, sort: OrderSort, factoryId = "") {
  const column: string | undefined = ORDER_SORTS[sort.column as keyof typeof ORDER_SORTS];
  return useInfiniteQuery({
    queryKey: keys.orderList(list, search, sort, factoryId),
    initialPageParam: null as ListKey | null,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }): Promise<{ orders: (Order & ListKey)[]; total: number }> => {
      const columns = column ? `${ORDER_LIST_COLUMNS}, sort_value:${column}` : ORDER_LIST_COLUMNS;
      let query = supabase.from("order_list").select(columns, pageParam ? undefined : { count: "exact" });
      // The database takes a single "or" filter, so the list's and the next page's are joined into one.
      query = pageParam ? query.or(`and(or(${orderListFilter(list)}),or(${listAfter(pageParam, column, sort.descending)}))`) : query.or(orderListFilter(list));
      if (search) query = query.ilike("search_text", likeText(search));
      if (factoryId) query = query.eq("factory_id", factoryId);
      if (column) query = query.order(column, { ascending: !sort.descending, nullsFirst: false });
      const { data, count, error } = await query
        .order("created_at", { ascending: false })
        .order("id")
        .limit(ORDER_LIST_PAGE)
        .overrideTypes<(Order & ListKey)[], { merge: false }>();
      if (error) throw new DbError(error);
      return { orders: data, total: count ?? 0 };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, page) => n + page.orders.length, 0);
      return last.orders.length === ORDER_LIST_PAGE && loaded < pages[0].total ? (last.orders.at(-1) ?? null) : null;
    },
  });
}

// Which orders a report covers (see reports.ts). A field left out matches every order; null matches the orders
// without one.
export type OrderMatch = {
  organization_id?: string | null;
  factory_id?: string | null;
  order_status?: string;
  added_from?: string; // added at or after this time
  added_before?: string; // added before this time
  order_id_contains?: string; // part of the Margen or factory order ID, in any case
};

// A report's order, with its lines when the report asks for them. It leaves out has_contact_email, which no report
// shows and which the database works out one order at a time (most of a download's time).
export type ReportOrder = Omit<Order, "has_contact_email"> & {
  lines: { size: string; quantity: number; custom_name: string | null; item: { item_code: string; name: string } }[];
  // The saved price, for admins; null when the order hasn't been priced (and always for anyone else).
  price?: { subtotal: number | null; shipping_cost: number | null; currency?: string; discount?: number | null } | null;
};

// A value for .or(), quoted so that commas and brackets in it are taken as they are.
const quoted = (text: string) => `"${text.replace(/[\\"]/g, (c) => `\\${c}`)}"`;

// The filters an orders query needs for a match, whatever it selects.
type OrderFilters<Q> = {
  eq(column: string, value: string): Q;
  is(column: string, value: null): Q;
  gte(column: string, value: string): Q;
  lt(column: string, value: string): Q;
  or(filters: string): Q;
};

// The orders after one, newest first: older ones, then those added at the same moment (e.g. in one import) with a
// later ID.
type OrderKey = { created_at: string; id: string };

const after = (last: OrderKey) =>
  `created_at.lt.${quoted(last.created_at)},and(created_at.eq.${quoted(last.created_at)},id.gt.${last.id})`;

// The filters for a match, and optionally only the orders after one. The database takes a single "or" filter, so
// when both need one they're joined into one.
function matching<Q extends OrderFilters<Q>>(query: Q, match: OrderMatch, afterOrder?: OrderKey): Q {
  let filtered = query;
  for (const column of ["organization_id", "factory_id", "order_status"] as const) {
    const value = match[column];
    if (value === null) filtered = filtered.is(column, null);
    else if (value !== undefined) filtered = filtered.eq(column, value);
  }
  if (match.added_from) filtered = filtered.gte("created_at", match.added_from);
  if (match.added_before) filtered = filtered.lt("created_at", match.added_before);
  const pattern = match.order_id_contains && quoted(likeText(match.order_id_contains));
  const ids = pattern && `margen_order_id.ilike.${pattern},factory_order_id.ilike.${pattern}`;
  const later = afterOrder && after(afterOrder);
  if (ids && later) filtered = filtered.or(`and(or(${ids}),or(${later}))`);
  else if (ids || later) filtered = filtered.or((ids || later) as string);
  return filtered;
}

// How many orders a report covers.
// Asked only once a report's search has run (match is null until then), so opening Reports asks nothing about orders.
export function useReportCount(match: OrderMatch | null) {
  return useQuery({
    enabled: match !== null,
    queryKey: keys.reportCount(match ?? {}),
    queryFn: async (): Promise<number> => {
      const { count, error } = await matching(supabase.from("orders").select("id", { count: "exact", head: true }), match!);
      if (error) throw new DbError(error);
      return count ?? 0;
    },
  });
}

// The orders a report covers, newest first, loaded when it's downloaded, 1,000 at a time (the most the database
// sends at once). Each page asks for the orders after the last one received, rather than skipping the ones before:
// skipping makes the database build every skipped order, so each page would cost more than the last.
const REPORT_PAGE = 1000;

export async function loadReportOrders(match: OrderMatch, withLines: boolean): Promise<ReportOrder[]> {
  const columns = withLines
    ? `${ORDER_REPORT_COLUMNS}, lines:order_items(size, quantity, custom_name, item:items(item_code, name))`
    : `${ORDER_REPORT_COLUMNS}, price:order_prices(subtotal, shipping_cost, currency, discount)`;
  const orders: ReportOrder[] = [];
  for (;;) {
    const page = unwrap(
      await matching(supabase.from("orders").select(columns), match, orders.at(-1))
        .order("created_at", { ascending: false })
        .order("id")
        .limit(REPORT_PAGE)
        .overrideTypes<(Omit<Order, "has_contact_email"> & { lines?: ReportOrder["lines"]; price?: ReportOrder["price"] })[], { merge: false }>(),
    );
    orders.push(...page.map((o) => ({ ...o, lines: o.lines ?? [] })));
    if (page.length < REPORT_PAGE) return orders;
  }
}

// Up to 20 Margen order IDs containing the text, newest first, to suggest while typing one.
// Looked up only once something is typed, so an empty box asks nothing.
export function useOrderIdSuggestions(text: string) {
  return useQuery({
    enabled: text !== "",
    queryKey: keys.orderIdSuggestions(text),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<string[]> => {
      const query = supabase.from("orders").select("margen_order_id").ilike("margen_order_id", likeText(text));
      return unwrap(await query.order("created_at", { ascending: false }).limit(20)).map((o) => o.margen_order_id);
    },
  });
}

// The orders a task can be about: those not shipped, cancelled or archived yet, newest first.
export type OrderChoice = Pick<Order, "id" | "margen_order_id"> & { factory: { name: string } | null };

export function useOpenOrders() {
  return useQuery({
    queryKey: keys.openOrders,
    queryFn: async (): Promise<OrderChoice[]> =>
      allRows((from, to) =>
        supabase
          .from("orders")
          .select("id, margen_order_id, factory:factories(name)")
          .is("archived_at", null)
          .in("order_status", OPEN_ORDER_STATUSES)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
  });
}

// The orders an approved design can be sent to: the open ones, with who they're for and their OneDrive folder.
export type DesignOrder = OrderChoice & Pick<Tables<"orders">, "onedrive_folder_id"> & { organization: { name: string } | null };

export function useOrdersForDesigns(enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.ordersForDesigns,
    queryFn: async (): Promise<DesignOrder[]> =>
      allRows((from, to) =>
        supabase
          .from("orders")
          .select("id, margen_order_id, onedrive_folder_id, factory:factories(name), organization:organizations(name)")
          .is("archived_at", null)
          .in("order_status", OPEN_ORDER_STATUSES)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
  });
}

// Written by a database trigger on every order change; newest first, with who made it.
// One order's history, newest first.
export function useOrderHistory(orderId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.orderHistory(orderId),
    queryFn: async (): Promise<OrderEvent[]> => {
      // Changes to the order, and the files added or deleted through the app (admins only read those), newest first.
      const [changes, files] = await Promise.all([
        supabase
          .from("order_events")
          .select("id, order_id, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .eq("order_id", orderId)
          .order("changed_at", { ascending: false })
          .then(unwrap),
        supabase
          .from("order_file_events")
          .select("id, order_id, action, part, name, changed_at, changed_by_name")
          .eq("order_id", orderId)
          .then(unwrap),
      ]);
      const fileEvents: OrderEvent[] = files.map((f) => ({
        id: f.id,
        order_id: f.order_id,
        action: `file_${f.action}`,
        changes: { part: { to: f.part }, name: { to: f.name } },
        changed_at: f.changed_at,
        changed_by_name: f.changed_by_name,
        author: null,
      }));
      return [...(changes as unknown as OrderEvent[]), ...fileEvents].sort((a, b) => b.changed_at.localeCompare(a.changed_at));
    },
  });
}
const ORDER_LINE_COLUMNS = "id, order_id, item_id, size, quantity, custom_name";

// One order's lines.
export function useOrderLines(orderId: string) {
  return useQuery({
    queryKey: keys.orderLines(orderId),
    queryFn: async (): Promise<OrderLine[]> => unwrap(await supabase.from("order_items").select(ORDER_LINE_COLUMNS).eq("order_id", orderId)),
  });
}

export type OrderRequestLine = Pick<Tables<"order_request_lines">, "id" | "item_id" | "size" | "quantity" | "custom_name"> & {
  item: { name: string; price_group_id: string | null } | null;
};
export type OrderRequest = Tables<"order_requests"> & { lines: OrderRequestLine[] };

// Order requests sent by clubs from the Order Entry page, newest first, with their lines. Admins only.
export function useOrderRequests(enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.orderRequests,
    queryFn: async (): Promise<OrderRequest[]> =>
      allRows((from, to) =>
        supabase
          .from("order_requests")
          .select("*, lines:order_request_lines(id, item_id, size, quantity, custom_name, item:items(name, price_group_id))")
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
  });
}

// The orders the signed-in user can see, counted by the database (see the my_order_counts migration) so the
// Dashboard doesn't load every order: every order for admins, their own for factories and clubs.
export type OrderCounts = {
  orders: number;
  order_statuses: Record<string, number>;
};

export function useMyOrderCounts() {
  return useQuery({
    queryKey: keys.myOrderCounts,
    queryFn: async () => unwrap(await supabase.rpc("my_order_counts")) as OrderCounts,
  });
}

// One factory's orders, counted the same way (see the factory_order_counts migration), for its page.
export function useFactoryOrderCounts(factoryId: string) {
  return useQuery({
    queryKey: keys.factoryOrderCounts(factoryId),
    queryFn: async () => unwrap(await supabase.rpc("factory_order_counts", { factory: factoryId })) as OrderCounts,
  });
}

// An order's saved price and shipping cost (see the order_prices migration): admins and the order's club read it;
// null when it has none yet, and for factories.
export type OrderPrice = Tables<"order_prices">;

export function useOrderPrice(orderId: string) {
  return useQuery({
    queryKey: keys.orderPrice(orderId),
    queryFn: async (): Promise<OrderPrice | null> => unwrap(await supabase.from("order_prices").select("*").eq("order_id", orderId).maybeSingle()),
  });
}
