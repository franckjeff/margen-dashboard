import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { invalidate } from "./mutations";
import { countNotes, loadReportOrders, useDashboardNotes, useOrderIdSuggestions, useOrganizations, useReportCount, useNotesAbout, useOpenOrders, useOrder, useOrderHistory, useOrderLines, useOrderList, useOrdersOf, useTasks } from "./queries";

// Records each request's table and filters. Each request answers with the next of `pages`, or with no rows.
const requests = vi.hoisted(() => [] as { table: string; filters: string[] }[]);
const pages = vi.hoisted(() => [] as unknown[][]);
// How many rows each request says match: the next of `counts`, or 3.
const counts = vi.hoisted(() => [] as number[]);
// The columns each request selected, in order.
const selects = vi.hoisted(() => [] as string[]);
vi.mock("../lib/supabase", async (original) => {
  const request = (table: string) => {
    const answer = { data: pages.shift() ?? [], error: null, count: counts.shift() ?? 3 };
    const entry = { table, filters: [] as string[] };
    requests.push(entry);
    const query = {
      select: (columns?: string) => {
        selects.push(columns ?? "");
        return query;
      },
      order: (column: string, options?: { ascending?: boolean }) => {
        entry.filters.push(`order ${column}${options?.ascending === false ? " desc" : ""}`);
        return query;
      },
      or: (filter: string) => {
        entry.filters.push(`or ${filter}`);
        return query;
      },
      is: (column: string, value: null) => {
        entry.filters.push(`${column} is ${value}`);
        return query;
      },
      ilike: (column: string, pattern: string) => {
        entry.filters.push(`${column} ilike ${pattern}`);
        return query;
      },
      gte: (column: string, value: string) => {
        entry.filters.push(`${column} >= ${value}`);
        return query;
      },
      lt: (column: string, value: string) => {
        entry.filters.push(`${column} < ${value}`);
        return query;
      },
      limit: (n: number) => {
        entry.filters.push(`limit ${n}`);
        return query;
      },
      range: (from: number, to: number) => {
        entry.filters.push(`rows ${from}-${to}`);
        return query;
      },
      overrideTypes: () => query,
      eq: (column: string, value: string) => {
        entry.filters.push(`${column}=${value}`);
        return query;
      },
      in: (column: string, values: string[]) => {
        entry.filters.push(`${column} in ${values.join(",")}`);
        return query;
      },
      maybeSingle: () => query,
      then: (resolve: (value: typeof answer) => unknown) => Promise.resolve(answer).then(resolve),
    };
    return query;
  };
  // A database function: answers with the next of `pages`, like a table.
  const rpc = (name: string) => request(`rpc ${name}`);
  return { ...(await original<typeof import("../lib/supabase")>()), supabase: { from: request, rpc } };
});

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

// What the order page's sections load.
const useOrderPage = () => [useOrder("o1"), useOrderLines("o1"), useOrderHistory("o1"), useNotesAbout("order_id", "o1")];
async function open(useHooks: () => { isSuccess: boolean }[]) {
  const { result } = renderHook(useHooks, { wrapper });
  await waitFor(() => expect(result.current.every((query) => query.isSuccess)).toBe(true));
}
const tables = () => requests.map((r) => r.table).sort();

beforeEach(() => {
  requests.length = 0;
  pages.length = 0;
  counts.length = 0;
  selects.length = 0;
  client = new QueryClient();
});

describe("an order's page asks only for its own data", () => {
  it("loads the order, its lines, its history and its notes, each filtered to it", async () => {
    await open(useOrderPage);
    expect(requests).toEqual([
      { table: "orders", filters: ["id=o1"] },
      { table: "order_items", filters: ["order_id=o1"] },
      { table: "order_events", filters: ["order_id=o1", "order changed_at desc"] },
      { table: "order_file_events", filters: ["order_id=o1"] },
      { table: "notes", filters: ["order_id=o1", "order created_at desc"] },
    ]);
  });

  it("refreshes them when their table changes", async () => {
    await open(useOrderPage);
    requests.length = 0;
    // Changing a line refetches the order's lines, its history (with its files) and the order (its piece count).
    await invalidate(client, "order_items");
    expect(tables()).toEqual(["order_events", "order_file_events", "order_items", "orders"]);
    requests.length = 0;
    await invalidate(client, "notes");
    expect(tables()).toEqual(["notes"]);
    requests.length = 0;
    await invalidate(client, "orders");
    expect(tables()).toEqual(["order_events", "order_file_events", "order_items", "orders"]);
  });
});

describe("record pages ask only for their own orders", () => {
  it("loads an organization's or factory's orders", async () => {
    await open(() => [useOrdersOf("organization_id", "org1"), useOrdersOf("factory_id", "f1")]);
    expect(requests).toEqual([
      { table: "orders", filters: ["organization_id=org1", "order created_at desc", "order id", "rows 0-999"] },
      { table: "orders", filters: ["factory_id=f1", "order created_at desc", "order id", "rows 0-999"] },
    ]);
  });

  it("refreshes them when an order changes", async () => {
    await open(() => [useOrdersOf("organization_id", "org1")]);
    requests.length = 0;
    await invalidate(client, "orders");
    expect(tables()).toEqual(["orders"]);
  });
});

describe("the order lists ask the database for one page of their own orders", () => {
  const newestFirst = ["order created_at desc", "order id", "limit 100"];

  it("loads the first 100 orders on the list, newest first", async () => {
    await open(() => [useOrderList("customs", "", { column: "", descending: false })]);
    expect(requests).toEqual([{ table: "order_list", filters: ["or and(archived_at.is.null,order_status.in.(new))", ...newestFirst] }]);
  });

  it("searches and sorts in the database, matching what was typed as it is", async () => {
    await open(() => [useOrderList("production-orders", "50%_off", { column: "organization", descending: true })]);
    expect(requests).toEqual([
      {
        table: "order_list",
        filters: ["or and(archived_at.is.null,order_status.in.(sent_to_factory,factory_accepted,artwork_approved,in_production))", "search_text ilike %50\\%\\_off%", "order sort_organization desc", ...newestFirst],
      },
    ]);
  });

  it("lists cancelled orders and archived ones on Cancelled & archived", async () => {
    await open(() => [useOrderList("archived-orders", "", { column: "pieces", descending: false })]);
    expect(requests).toEqual([{ table: "order_list", filters: ["or archived_at.not.is.null,order_status.eq.cancelled", "order pieces", ...newestFirst] }]);
  });

  // A full first page of 100 orders, of 250, the last added at noon with ID "o99", sorted by organization.
  async function showMore(organization: string | null) {
    pages.push(Array.from({ length: 100 }, (_, i) => ({ id: `o${i}`, created_at: "2026-11-29T12:00:00+00:00", sort_value: organization })));
    counts.push(250);
    const { result } = renderHook(() => useOrderList("production-orders", "", { column: "organization", descending: true }), { wrapper });
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await result.current.fetchNextPage();
    await waitFor(() => expect(requests).toHaveLength(2));
    return requests[1].filters[0];
  }
  const list = "or(and(archived_at.is.null,order_status.in.(sent_to_factory,factory_accepted,artwork_approved,in_production)))";
  const later = 'or(created_at.lt."2026-11-29T12:00:00+00:00",and(created_at.eq."2026-11-29T12:00:00+00:00",id.gt.o99))';

  it("asks for the next page after the last order loaded, not by skipping", async () => {
    expect(await showMore("Acme")).toBe(`or and(${list},or(sort_organization.lt."Acme",sort_organization.is.null,and(sort_organization.eq."Acme",${later})))`);
  });

  it("after an order with no value in the sorted column, asks only for the others without one", async () => {
    expect(await showMore(null)).toBe(`or and(${list},or(and(sort_organization.is.null,${later})))`);
  });

  it("refreshes when an order changes", async () => {
    await open(() => [useOrderList("customs", "", { column: "", descending: false })]);
    requests.length = 0;
    await invalidate(client, "orders");
    expect(tables()).toEqual(["order_list"]);
  });
});

describe("other pages ask only for the orders they need", () => {
  it("the task form loads only open orders", async () => {
    await open(() => [useOpenOrders()]);
    expect(requests).toEqual([{ table: "orders", filters: ["archived_at is null", "order_status in new,sent_to_factory,factory_accepted,artwork_approved,in_production", "order created_at desc", "order id", "rows 0-999"] }]);
  });
});

describe("reports ask the database for their orders", () => {
  it("counts the orders matching the filters, without loading them", async () => {
    await open(() => [
      useReportCount({ organization_id: null, factory_id: "f1", added_from: "2026-11-01T00:00", added_before: "2026-12-01T00:00" }),
    ]);
    expect(requests).toEqual([
      { table: "orders", filters: ["organization_id is null", "factory_id=f1", "created_at >= 2026-11-01T00:00", "created_at < 2026-12-01T00:00"] },
    ]);
  });

  it("looks for part of either order ID, taking commas, quotes and wildcards as typed", async () => {
    await open(() => [useReportCount({ order_id_contains: 'a,"_' })]);
    expect(requests).toEqual([
      // In quotes, a quote and a backslash are escaped, and the _ was already escaped for ilike.
      { table: "orders", filters: ['or margen_order_id.ilike."%a,\\"\\\\_%",factory_order_id.ilike."%a,\\"\\\\_%"'] },
    ]);
  });

  it("loads the matching orders when downloading, newest first, a page at a time", async () => {
    expect(await loadReportOrders({ order_status: "shipped" }, true)).toEqual([]);
    expect(requests).toEqual([{ table: "orders", filters: ["order_status=shipped", "order created_at desc", "order id", "limit 1000"] }]);
  });

  // 1,000 orders, the last added at noon with ID "o999".
  const fullPage = () => Array.from({ length: 1000 }, (_, i) => ({ id: `o${i}`, created_at: "2026-11-29T12:00:00+00:00" }));

  it("leaves out whether the organization has a contact email, which no report shows and which is slow to work out", async () => {
    await loadReportOrders({}, true);
    expect(selects[0]).toContain("pieces");
    expect(selects[0]).toContain("lines:order_items(");
    expect(selects[0]).not.toContain("has_contact_email");
  });

  it("asks for each next page after the last order received, not by skipping", async () => {
    pages.push(fullPage());
    expect(await loadReportOrders({ order_status: "shipped" }, false)).toHaveLength(1000);
    const later = 'created_at.lt."2026-11-29T12:00:00+00:00",and(created_at.eq."2026-11-29T12:00:00+00:00",id.gt.o999)';
    expect(requests.map((r) => r.filters)).toEqual([
      ["order_status=shipped", "order created_at desc", "order id", "limit 1000"],
      ["order_status=shipped", `or ${later}`, "order created_at desc", "order id", "limit 1000"],
    ]);
  });

  it("joins the next-page filter with an order ID search into one", async () => {
    pages.push(fullPage());
    await loadReportOrders({ order_id_contains: "12" }, false);
    const ids = 'margen_order_id.ilike."%12%",factory_order_id.ilike."%12%"';
    const later = 'created_at.lt."2026-11-29T12:00:00+00:00",and(created_at.eq."2026-11-29T12:00:00+00:00",id.gt.o999)';
    expect(requests[1].filters[0]).toBe(`or and(or(${ids}),or(${later}))`);
  });

  it("suggests up to 20 order IDs containing what's typed", async () => {
    await open(() => [useOrderIdSuggestions("2026_1")]);
    expect(requests).toEqual([{ table: "orders", filters: ["margen_order_id ilike %2026\\_1%", "order created_at desc", "limit 20"] }]);
  });
});

describe("the Dashboard asks only for what it shows", () => {
  it("loads the newest 50 notes this user hasn't hidden", async () => {
    await open(() => [useDashboardNotes()]);
    expect(requests).toEqual([{ table: "notes", filters: ["note_dismissals is null", "order created_at desc", "limit 50"] }]);
  });
});

describe("countNotes", () => {
  it("counts the notes about the records being deleted, without loading them", async () => {
    expect(await countNotes("athlete_id", ["a1", "a2"])).toBe(3);
    expect(requests).toEqual([{ table: "notes", filters: ["athlete_id in a1,a2"] }]);
  });
});

describe("the organizations", () => {
  it("get every organization's counts in one request, with 0 for those with nothing to count", async () => {
    pages.push(
      [
        { id: "g1", name: "Outrigger", organization_contacts: [] },
        { id: "g2", name: "Sunset", organization_contacts: [] },
      ],
      [{ organization_id: "g1", order_count: 12, open_order_count: 3, account_count: 2 }],
    );
    const { result } = renderHook(useOrganizations, { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests.map((r) => r.table)).toEqual(["organizations", "rpc organization_counts"]);
    expect(selects[0]).not.toContain("organization_order_count");
    expect(result.current.data?.map((o) => [o.name, o.order_count, o.open_order_count, o.account_count])).toEqual([
      ["Outrigger", 12, 3, 2],
      ["Sunset", 0, 0, 0],
    ]);
  });
});

describe("a list longer than the database sends at once", () => {
  const row = (i: number) => ({ id: `t${i}` });
  it("is asked for 1,000 rows at a time until it's complete", async () => {
    pages.push(Array.from({ length: 1000 }, (_, i) => row(i)), [row(1000), row(1001)]);
    const { result } = renderHook(useTasks, { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toHaveLength(1002);
    expect(result.current.data?.at(-1)?.id).toBe("t1001");
    // The id comes last in the order, so no two rows tie between one page and the next.
    expect(requests.map((r) => r.filters.slice(-2))).toEqual([
      ["order id", "rows 0-999"],
      ["order id", "rows 1000-1999"],
    ]);
  });

  it("asks once more when it ends exactly on a full page, and once when it's short", async () => {
    pages.push(Array.from({ length: 1000 }, (_, i) => row(i)));
    await open(() => [useTasks()]);
    expect(requests).toHaveLength(2);
    requests.length = 0;
    client = new QueryClient();
    pages.push([row(1)]);
    await open(() => [useTasks()]);
    expect(requests).toHaveLength(1);
  });
});
