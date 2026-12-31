import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { doneOf, pathOf, subOf, TopSearch, type Hit } from "./TopSearch";

let signedIn = { userId: "me", role: "admin" };
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));

const done = (data: unknown) => ({ data, isPending: false, isError: false, isSuccess: true, status: "success" });
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useTasks: () =>
    done([
      { id: "t1", number: 7, title: "Send size chart", status: "todo", assignee_id: "me", assignee_name: "Me", due_date: "2026-12-30" },
      { id: "t2", number: 8, title: "Someone else's", status: "todo", assignee_id: "ana", assignee_name: "Ana", due_date: null },
    ]),
}));

const hits: Hit[] = [
  { kind: "task", id: "t61", title: "Gorge banners", detail: { number: 61, status: "in_progress", assignee: "Ana Lopes", due: "2027-01-05" }, snippet: null, rank: 1 },
  { kind: "order", id: "o1", title: "2026_4_LANAKILA", detail: { organization: "Lanakila", status: "accepted", archived: false }, snippet: "…ship the Gorge kit…", rank: 3 },
  { kind: "event", id: "e1", title: "Gorge Downwind Champs", detail: { date: "2027-07-12", state: "Washington", country: "United States" }, snippet: null, rank: 1 },
];
const rpc = vi.fn(async () => ({ data: hits, error: null }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: { rpc: (...args: unknown[]) => rpc(...(args as [])) },
}));

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <TopSearch />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  signedIn = { userId: "me", role: "admin" };
  localStorage.clear();
  rpc.mockClear();
});

describe("Top search", () => {
  it("opens with Ctrl+K, showing my open tasks when nothing is typed", async () => {
    const user = userEvent.setup();
    show();
    await user.keyboard("{Control>}k{/Control}");
    const results = screen.getByRole("listbox", { name: "Results" });
    expect(within(results).getByRole("heading", { name: "My tasks" })).toBeInTheDocument();
    expect(within(results).getByText("#7 Send size chart")).toBeInTheDocument();
    expect(within(results).queryByText(/Someone else's/)).not.toBeInTheDocument();
  });

  it("groups results, says where a note matched, and opens the top hit with Enter", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Search everything" }));
    await user.type(screen.getByRole("combobox", { name: "Search everything" }), "gorge");
    const results = screen.getByRole("listbox", { name: "Results" });
    expect(await within(results).findByText("#61 Gorge banners")).toBeInTheDocument();
    expect(within(results).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Tasks", "Orders", "Events"]);
    expect(within(results).getByText("…ship the Gorge kit…")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith("search_everything", { query: "gorge", per_kind: 5 });
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/tasks/61");
  });

  it("moves with the arrows and remembers what was opened under Recent", async () => {
    const user = userEvent.setup();
    show();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox", { name: "Search everything" }), "gorge");
    await screen.findByText("#61 Gorge banners");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/events/e1");
    await user.keyboard("{Control>}k{/Control}");
    const results = screen.getByRole("listbox", { name: "Results" });
    expect(within(results).getByRole("heading", { name: "Recent" })).toBeInTheDocument();
    expect(within(results).getByText("Gorge Downwind Champs")).toBeInTheDocument();
  });
});

describe("On a phone", () => {
  it("closes with its button, and stays above the keyboard", async () => {
    const seen = Object.assign(new EventTarget(), { height: 700 });
    vi.stubGlobal("visualViewport", seen);
    const user = userEvent.setup();
    show();
    await user.click(screen.getByRole("button", { name: "Search everything" }));
    const box = screen.getByRole("dialog", { name: "Search everything" });
    expect(box.style.getPropertyValue("--seen-height")).toBe("700px");
    seen.height = 380;
    seen.dispatchEvent(new Event("resize"));
    expect(box.style.getPropertyValue("--seen-height")).toBe("380px");
    await user.click(within(box).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("Typing fast", () => {
  it("opens the top result when Enter is pressed before the results come, and Esc closes at once", async () => {
    const user = userEvent.setup();
    show();
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox", { name: "Search everything" }), "gorge{Enter}");
    await vi.waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/tasks/61"));
    await user.keyboard("{Control>}k{/Control}");
    await user.type(screen.getByRole("combobox", { name: "Search everything" }), "go");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("combobox", { name: "Search everything" })).not.toBeInTheDocument();
  });
});

describe("Where a result opens", () => {
  it("leaves out results a person has no page for, and sends a club to its own organization", () => {
    expect(pathOf({ kind: "order", id: "o1", detail: {} }, "club")).toBe("/customs/o1");
    expect(pathOf({ kind: "organization", id: "g1", detail: {} }, "club")).toBe("/my-organization");
    expect(pathOf({ kind: "lead", id: "l1", detail: {} }, "marketing")).toBeNull();
    expect(pathOf({ kind: "task", id: "t1", detail: { number: 42 } }, "designer")).toBe("/tasks/42");
  });

  it("says a task's status, who has it and when it's due", () => {
    expect(subOf({ kind: "task", detail: { status: "todo", assignee: "Ana Lopes", due: "2027-01-05" } })).toMatch(/^To do · Ana Lopes · due Jan 5, 2027$/);
    expect(subOf({ kind: "task", detail: { status: "todo", assignee: null } })).toBe("To do · Nobody yet");
  });

  it("says when a result with no due date was created", () => {
    expect(subOf({ kind: "task", detail: { status: "todo", assignee: "Ana Lopes", created: "2026-12-20T10:00:00Z" } })).toBe("To do · Ana Lopes · created Dec 20, 2026");
    expect(subOf({ kind: "order", detail: { organization: "Hui Nalu", status: "sent_to_factory", created: "2026-12-20T10:00:00Z" } })).toBe("Hui Nalu · Sent to factory · created Dec 20, 2026");
    // A club sees fewer steps.
    expect(subOf({ kind: "order", detail: { organization: "Hui Nalu", status: "sent_to_factory" } }, true)).toBe("Hui Nalu · In production");
  });

  it("marks finished results: done tasks, shipped, cancelled or archived orders, done projects", () => {
    expect(doneOf({ kind: "task", detail: { status: "done" } })).toBe("Done");
    expect(doneOf({ kind: "task", detail: { status: "todo" } })).toBeNull();
    expect(doneOf({ kind: "order", detail: { status: "shipped" } })).toBe("Shipped");
    expect(doneOf({ kind: "order", detail: { status: "received", archived: true } })).toBe("Archived");
    expect(doneOf({ kind: "project", detail: { status: "archived" } })).toBe("Archived");
    expect(doneOf({ kind: "event", detail: {} })).toBeNull();
  });
});

describe("calls in the search", () => {
  const call = { kind: "call" as const, id: "c1", detail: { topic: "Content strategy", at: "2027-01-05T10:00:00Z", status: "scheduled" } };
  it("open on their page, for those who have Calls", () => {
    expect(pathOf(call, "admin")).toBe("/calls/c1");
    expect(pathOf(call, "marketing")).toBe("/calls/c1");
    expect(pathOf(call, "designer")).toBeNull();
  });
  it("say their status, day and topic, and are finished once done or cancelled", () => {
    expect(subOf(call)).toMatch(/^Scheduled · .*2027.* · Content strategy$/);
    expect(doneOf(call)).toBeNull();
    expect(doneOf({ ...call, detail: { status: "cancelled" } })).toBe("Cancelled");
  });
});
