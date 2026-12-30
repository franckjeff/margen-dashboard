import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { DashboardPage } from "./DashboardPage";

const signedIn = vi.hoisted(() => ({ userId: "me", role: "admin", firstName: "Me" }));
const saved = vi.hoisted(() => ({ layout: null as unknown }));
const rpc = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({ notes: [] as unknown[], mentions: [] as unknown[], tasks: [] as unknown[], leads: [] as unknown[], orders: [] as unknown[], projects: [] as unknown[], meetings: [] as unknown[] }));
const update = vi.hoisted(() => vi.fn());

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    rpc: async (name: string, args: object) => {
      rpc(name, args);
      return { data: name === "order_approvals_state" ? { document_name: null, document: { files: [] }, artwork: { files: (args as { order_id: string }).order_id === "o1" ? [{}] : [] } } : null, error: null };
    },
    from: () => ({
      update: (row: object) => ({
        eq: (_: string, id: string) => ({
          select: async () => {
            update(id, row);
            return { data: [{ id }], error: null };
          },
        }),
      }),
    }),
  },
}));
vi.mock("./Scrapbook", () => ({ Scrapbook: () => <section>Scrapbook section</section> }));
vi.mock("./AppErrors", () => ({ AppErrorsBadge: () => <span>25 app errors</span> }));
vi.mock("../../data/queries", async (original) => {
  const ok = (data: unknown) => ({ data, isPending: false, isError: false });
  return {
    ...(await original<typeof import("../../data/queries")>()),
    useDashboardLayout: () => ok(saved.layout),
    useDashboardNotes: () => ok({ notes: db.notes, total: db.notes.length }),
    useMyMentions: () => ok(db.mentions),
    useTasks: () => ok(db.tasks),
    useLeads: () => ok(db.leads),
    useCurrentOrders: () => ok(db.orders),
    useProjects: () => ok(db.projects),
    useOrderRequests: () => ok([]),
    useBugReports: () => ok([]),
    useMenuCount: () => ok(0),
    useEvents: () => ok([]),
    useAthletes: () => ok([]),
    useEventGoing: () => ok([]),
    useMeetings: () => ok(db.meetings),
    useMeetingPeople: () => ok([{ id: "ann", first_name: "Ann", last_name: null, email: "a@b.c", role: "admin" }]),
    useMyOrderCounts: () => ok({ orders: 3, order_statuses: { in_production: 3 } }),
  };
});

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

const titles = (column: Element) => Array.from(column.querySelectorAll(".dash-block"), (b) => (b.querySelector("h2")?.firstChild?.textContent ?? b.textContent ?? "").trim().replace(" section", ""));
// The sections' titles: the wide column, then the right one.
const columns = () => Array.from(document.querySelectorAll(".dash-column"), titles);

beforeEach(() => {
  rpc.mockReset();
  update.mockReset();
  saved.layout = null;
  for (const key of Object.keys(db) as (keyof typeof db)[]) db[key] = [];
  signedIn.role = "admin";
});

const task = (id: string, more = {}) => ({ id, number: 1, title: id, status: "todo", due_date: null, assignee_id: "me", labels: [], project: null, design: null, ...more });

describe("Dashboard layout", () => {
  it("shows each role its own sections", () => {
    const expected: Record<string, string[][]> = {
      admin: [["Needs you", "Scrapbook"], ["Coming up", "Your projects", "Notes"]],
      marketing: [["Needs you", "Scrapbook"], ["Coming up", "Your projects", "Notes"]],
      factory: [["Needs you"], ["Your orders", "Notes"]],
      club: [["Your orders", "Needs you"]],
      designer: [["Needs you"], ["Coming up", "Notes"]],
      athlete: [["Needs you"], ["Coming up"]],
      dealer: [["Needs you", "Scrapbook"], ["Coming up"]],
    };
    for (const [role, sections] of Object.entries(expected)) {
      signedIn.role = role;
      const { unmount } = renderPage();
      expect(columns(), role).toEqual(sections);
      expect(Boolean(screen.queryByText("25 app errors")), role).toBe(role === "admin");
      expect(Boolean(screen.queryByRole("link", { name: "Submit an order" })), role).toBe(role === "club");
      expect(Boolean(screen.queryByRole("link", { name: "Create an order" })), role).toBe(role === "admin");
      expect(Boolean(screen.queryByRole("link", { name: "Create a task" })), role).toBe(["admin", "marketing", "dealer"].includes(role));
      unmount();
    }
  });

  it("follows the saved layout, and starts afresh from one saved before the new design", () => {
    saved.layout = [{ id: "notes", half: false }, { id: "needs", half: true }, { id: "coming", hidden: true }];
    const { unmount } = renderPage();
    expect(columns()[0][0]).toBe("Notes");
    expect(columns()[1]).toEqual(["Needs you", "Your projects"]);
    unmount();
    saved.layout = [{ id: "welcome", half: true }, { id: "notes" }, { id: "projects", hidden: true }];
    renderPage();
    expect(columns()).toEqual([["Needs you", "Scrapbook"], ["Coming up", "Your projects", "Notes"]]);
  });

  it("customizes it: moves, removes and changes columns, then saves", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("button", { name: "Move Notes up" }));
    await user.click(screen.getByRole("button", { name: "Remove Coming up" }));
    await user.click(screen.getByRole("button", { name: "Right column: Scrapbook" }));
    expect(within(screen.getByRole("group", { name: "Add a section" })).getByRole("button", { name: "Add Coming up" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(rpc).toHaveBeenCalledWith("set_my_dashboard_layout", {
      layout: [
        { id: "needs", hidden: false, half: false },
        { id: "coming", hidden: true, half: true },
        { id: "notes", hidden: false, half: true },
        { id: "projects", hidden: false, half: true },
        { id: "scrapbook", hidden: false, half: true },
      ],
    });
  });

  it("cancels without saving, and resets to the usual layout", async () => {
    saved.layout = [{ id: "notes" }, { id: "needs" }];
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("button", { name: "Remove Notes" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(rpc).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("button", { name: "Reset to usual" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(rpc).toHaveBeenCalledWith("set_my_dashboard_layout", { layout: null });
  });
});

describe("Needs you", () => {
  it("says when nothing is waiting", () => {
    renderPage();
    expect(screen.getByText("Nothing is waiting for you right now.")).toBeInTheDocument();
  });

  it("lists what's waiting, and counts the orders waiting for their factory apart", async () => {
    const order = (id: string, name: string) => ({ id, margen_order_id: name, order_status: "factory_accepted", needed_by: "2027-01-23", organization: null, factory_id: "f" });
    db.orders = [order("o1", "2027_1_READY"), order("o2", "2027_2_NOT_YET")];
    db.leads = [{ id: "l1", first_name: "Kai", last_name: "Lee", status: "new" }, { id: "l2", first_name: "Old", last_name: "One", status: "contacted" }];
    db.tasks = [task("late one", { due_date: "2020-01-01" }), task("someone else's", { assignee_id: "ann", due_date: "2020-01-01" })];
    renderPage();
    expect(await screen.findByRole("link", { name: "Review: 2027_1_READY" })).toHaveAttribute("href", "/customs/o1");
    expect(screen.queryByText("2027_2_NOT_YET")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 more order waits for its factory" })).toHaveAttribute("href", "/production-orders");
    expect(screen.getByRole("link", { name: "Kai Lee" })).toHaveAttribute("href", "/leads/l1");
    expect(screen.queryByText("Old One")).not.toBeInTheDocument();
    expect(screen.queryByText("someone else's")).not.toBeInTheDocument();
    expect(screen.getByText("1 order, 1 new lead and 1 late task")).toBeInTheDocument();
  });

  it("never asks about a club's approvals, which only MARGEN and the factory see", () => {
    signedIn.role = "club";
    db.orders = [{ id: "o1", margen_order_id: "2027_1_OURS", order_status: "factory_accepted", needed_by: null, created_at: "2026-12-30T00:00:00Z" }];
    renderPage();
    expect(screen.getByRole("link", { name: "2027_1_OURS" })).toBeInTheDocument();
    expect(screen.getByText("Nothing is waiting for you right now.")).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("shows the first tasks, the rest on a click, and ticks one done", async () => {
    signedIn.role = "designer";
    db.tasks = Array.from({ length: 7 }, (_, i) => task(`Task ${i}`));
    const user = userEvent.setup();
    renderPage();
    const shown = () => screen.getAllByRole("link", { name: /^Task \d$/ }).length;
    expect(shown()).toBe(5);
    await user.click(screen.getByRole("button", { name: "2 more tasks" }));
    expect(shown()).toBe(7);
    await user.click(screen.getByRole("button", { name: "Mark Task 0 done" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith("Task 0", { status: "done" }));
  });
});

describe("the other sections", () => {
  const note = (i: number) => ({ id: `n${i}`, task_id: `t${i}`, body: `Note ${i}`, created_at: "2026-12-16T02:09:41Z", created_by: "franck", author_name: "Franck Tetard", task: { title: `Task ${i}`, number: i }, mentions: [] });

  it("shows the newest notes with a Reply that opens the page ready to answer, and the rest with View all", async () => {
    signedIn.role = "marketing";
    db.notes = Array.from({ length: 5 }, (_, i) => note(i));
    const user = userEvent.setup();
    renderPage();
    expect(screen.getAllByRole("link", { name: "Reply" }).map((a) => a.getAttribute("href"))).toEqual(["/tasks/0?reply=n0", "/tasks/1?reply=n1", "/tasks/2?reply=n2"]);
    await user.click(screen.getByRole("button", { name: "View all (5)" }));
    expect(screen.getAllByRole("link", { name: "Reply" })).toHaveLength(5);
  });

  it("ticks a mention off", async () => {
    db.mentions = [{ note_id: "n1", note: note(1) }];
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("mention_done", { note_id: "n1" }));
  });

  it("shows only the meetings that are on and agreed to", () => {
    const meeting = (id: string, more = {}) => ({ id, title: id, kind: "video", status: "on", proposed_by: "ann", starts_at: "2030-01-08T10:00:00Z", ends_at: "2030-01-08T10:30:00Z", people: [{ user_id: "me", answer: "accepted" }], ...more });
    db.meetings = [meeting("Agreed"), meeting("Not answered", { people: [{ user_id: "me", answer: "pending" }] }), meeting("Cancelled", { status: "cancelled" })];
    renderPage();
    expect(screen.getByText("Agreed")).toBeInTheDocument();
    expect(screen.getByText(/with Ann,/)).toBeInTheDocument();
    expect(screen.queryByText("Not answered")).not.toBeInTheDocument();
    expect(screen.queryByText("Cancelled")).not.toBeInTheDocument();
  });

  it("shows how much of each project is done, with private ones apart", () => {
    const project = (id: string, more = {}) => ({ id, name: id, status: "active", owner_id: "me", delegates: [], labels: [], due_date: null, admins_only: false, ...more });
    db.projects = [project("Gorge"), project("Shop", { admins_only: true }), project("Not mine", { owner_id: "ann" })];
    db.tasks = [task("a", { project_id: "Gorge", status: "done" }), task("b", { project_id: "Gorge", assignee_id: "ann" })];
    renderPage();
    expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
    expect(within(screen.getByRole("heading", { name: /Private projects/ }).closest(".dash-group") as HTMLElement).getByRole("link", { name: "Shop" })).toBeInTheDocument();
    expect(screen.queryByText("Not mine")).not.toBeInTheDocument();
  });
});
