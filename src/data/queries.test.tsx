import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { invalidate } from "./mutations";
import { countNotes, useItemLines, useNotesAbout, useOrder, useOrderHistory, useOrderLines, useOrdersOf } from "./queries";

// Records each request's table and filters; every request answers with no rows.
const requests = vi.hoisted(() => [] as { table: string; filters: string[] }[]);
vi.mock("../lib/supabase", async (original) => {
  const answer = { data: [], error: null, count: 3 };
  const request = (table: string) => {
    const entry = { table, filters: [] as string[] };
    requests.push(entry);
    const query = {
      select: () => query,
      order: () => query,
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
  return { ...(await original<typeof import("../lib/supabase")>()), supabase: { from: request } };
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
  client = new QueryClient();
});

describe("an order's page asks only for its own data", () => {
  it("loads the order, its lines, its history and its notes, each filtered to it", async () => {
    await open(useOrderPage);
    expect(requests).toEqual([
      { table: "orders", filters: ["id=o1"] },
      { table: "order_items", filters: ["order_id=o1"] },
      { table: "order_events", filters: ["order_id=o1"] },
      { table: "notes", filters: ["order_id=o1"] },
    ]);
  });

  it("refreshes them when their table changes", async () => {
    await open(useOrderPage);
    requests.length = 0;
    // Changing a line refetches the order's lines, its history and the order (its piece count).
    await invalidate(client, "order_items");
    expect(tables()).toEqual(["order_events", "order_items", "orders"]);
    requests.length = 0;
    await invalidate(client, "notes");
    expect(tables()).toEqual(["notes"]);
    requests.length = 0;
    await invalidate(client, "orders");
    expect(tables()).toEqual(["order_events", "order_items", "orders"]);
  });
});

describe("record pages ask only for their own orders", () => {
  it("loads an organization's or factory's orders, and the lines using an item", async () => {
    await open(() => [useOrdersOf("organization_id", "org1"), useOrdersOf("factory_id", "f1"), useItemLines("i1")]);
    expect(requests).toEqual([
      { table: "orders", filters: ["organization_id=org1"] },
      { table: "orders", filters: ["factory_id=f1"] },
      { table: "order_items", filters: ["item_id=i1"] },
    ]);
  });

  it("refreshes them when an order changes", async () => {
    await open(() => [useOrdersOf("organization_id", "org1"), useItemLines("i1")]);
    requests.length = 0;
    await invalidate(client, "orders");
    expect(tables()).toEqual(["order_items", "orders"]);
  });
});

describe("countNotes", () => {
  it("counts the notes about the records being deleted, without loading them", async () => {
    expect(await countNotes("athlete_id", ["a1", "a2"])).toBe(3);
    expect(requests).toEqual([{ table: "notes", filters: ["athlete_id in a1,a2"] }]);
  });
});
