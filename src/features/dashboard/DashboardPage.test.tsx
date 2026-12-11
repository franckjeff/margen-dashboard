import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { DashboardPage } from "./DashboardPage";

const signedIn = vi.hoisted(() => ({ userId: "me", role: "admin", firstName: "Me" }));
const saved = vi.hoisted(() => ({ layout: null as unknown }));
const rpc = vi.hoisted(() => vi.fn());

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    rpc: async (name: string, args: object) => {
      rpc(name, args);
      return { data: null, error: null };
    },
  },
}));
// Each section stands in as its name: these tests are about where they go.
vi.mock("./Upcoming", () => ({
  UpcomingTasks: () => <section>Tasks section</section>,
  UpcomingMeetings: () => <section>Meetings section</section>,
  UpcomingProjects: () => <section>Projects section</section>,
}));
vi.mock("./OrderFlow", () => ({ OrderFlow: () => <section>Flow section</section>, FactoryOrderFlow: () => <section>Flow section</section> }));
vi.mock("./Scrapbook", () => ({ Scrapbook: () => <section>Scrapbook section</section> }));
vi.mock("./AppErrors", () => ({ AppErrors: () => <section>Errors section</section> }));
const none = { data: [], isPending: false, isError: false };
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useDashboardLayout: () => ({ data: saved.layout, isPending: false, isError: false }),
  useDashboardCounts: () => ({ data: { orders: 12, open_leads: 3 } }),
  useMenuCount: () => ({ data: 7 }),
  useDashboardNotes: () => ({ data: { notes: [], total: 0 }, isPending: false, isError: false }),
  useMyOrderCounts: () => ({ data: { orders: 4, order_statuses: { received: 1, in_production: 2 }, production_statuses: {} } }),
  useFactories: () => ({ data: [{ id: "f", name: "Sample Factory" }], isPending: false, isError: false }),
  useOrganizations: () => none,
}));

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

// The sections' names, in the order they're drawn.
const order = () =>
  Array.from(document.querySelectorAll(".dash-block"), (b) => {
    const text = b.textContent ?? "";
    return ["Tasks", "Projects", "Meetings", "Flow", "Scrapbook", "Errors"].find((s) => text.includes(`${s} section`)) ?? (text.includes("Notes") ? "Notes" : text.includes("Quote of the day") ? "Quote" : text.includes("Welcome back") ? "Welcome" : text.includes("Create an order") ? "Actions" : "Counts");
  });

beforeEach(() => {
  rpc.mockReset();
  saved.layout = null;
  signedIn.role = "admin";
});

describe("Dashboard layout", () => {
  it("shows the usual layout when nothing is saved", () => {
    renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Actions", "Tasks", "Projects", "Meetings", "Flow", "Counts", "Scrapbook", "Notes", "Errors"]);
    // The action bar's buttons do what Add and Import from Excel do on New.
    expect(screen.getByRole("link", { name: "Create an order" })).toHaveAttribute("href", "/customs/new");
    expect(screen.getByRole("link", { name: "Upload an order" })).toHaveAttribute("href", "/customs/import");
    // Welcome back and the quote sit side by side.
    expect(screen.getByText("Quote of the day").closest(".dash-block")).toHaveClass("half");
    expect(screen.getByText("Tasks section").closest(".dash-block")).not.toHaveClass("half");
  });

  it("follows the saved layout: order, hidden sections and half widths", () => {
    saved.layout = [{ id: "notes", half: true }, { id: "tasks", half: true }, { id: "welcome", hidden: true }, { id: "errors", hidden: true }];
    renderPage();
    // The quote and the actions weren't in the saved layout: they go where they usually are, after Welcome back.
    expect(order()).toEqual(["Notes", "Tasks", "Quote", "Actions", "Projects", "Meetings", "Flow", "Counts", "Scrapbook"]);
    expect(screen.getByText("Tasks section").closest(".dash-block")).toHaveClass("half");
    expect(screen.queryByText("Welcome back")).not.toBeInTheDocument();
  });

  it("customizes it: moves, hides and halves sections, then saves", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("button", { name: "Move Scrapbook up" }));
    await user.click(screen.getByRole("button", { name: "Hide App errors" }));
    await user.click(screen.getByRole("button", { name: "Half width: Upcoming meetings" }));
    await user.click(screen.getByRole("button", { name: "Half width: Quote of the day" }));
    // Hidden sections stay listed while customizing, so they can be shown again.
    expect(screen.getByRole("button", { name: "Show App errors" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(rpc).toHaveBeenCalledWith("set_my_dashboard_layout", {
      layout: [
        { id: "welcome", hidden: false, half: true },
        { id: "quote", hidden: false, half: false },
        { id: "actions", hidden: false, half: false },
        { id: "tasks", hidden: false, half: false },
        { id: "projects", hidden: false, half: false },
        { id: "meetings", hidden: false, half: true },
        { id: "flow", hidden: false, half: false },
        { id: "scrapbook", hidden: false, half: false },
        {
          id: "counts",
          hidden: false,
          half: false,
          tiles: ["orders", "new_order_requests", "open_leads", "athletes", "organizations", "contacts", "links", "contacts_without_organization", "open_bugs"],
        },
        { id: "notes", hidden: false, half: false },
        { id: "errors", hidden: true, half: false },
      ],
    });
    expect(screen.getByRole("button", { name: "Customize" })).toBeInTheDocument();
  });

  it("cancels without saving, and resets to the usual layout", async () => {
    saved.layout = ["notes", "welcome", "quote", "tasks", "meetings", "flow", "counts", "scrapbook", "errors"].map((id) => ({ id }));
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("button", { name: "Move Upcoming tasks up" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(rpc).not.toHaveBeenCalled();
    expect(order()[0]).toBe("Notes");
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("button", { name: "Reset to usual" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(rpc).toHaveBeenCalledWith("set_my_dashboard_layout", { layout: null });
  });

  it("gives club users a Submit an order button under Welcome back and the quote", () => {
    signedIn.role = "club";
    renderPage();
    expect(screen.getByRole("link", { name: "Submit an order" })).toHaveAttribute("href", "/order");
    expect(screen.queryByRole("link", { name: "Create an order" })).not.toBeInTheDocument();
  });

  it("gives factory users their own sections, without meetings", async () => {
    signedIn.role = "factory";
    const user = userEvent.setup();
    renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Tasks", "Flow", "Counts", "Scrapbook"]);
    await user.click(screen.getByRole("button", { name: "Customize" }));
    const bars = within(document.querySelector(".dashboard-layout") as HTMLElement).getAllByRole("button", { name: /^Hide / });
    expect(bars.map((b) => b.getAttribute("aria-label"))).toEqual(["Hide Welcome back", "Hide Quote of the day", "Hide Upcoming tasks", "Hide Orders by status", "Hide Orders", "Hide Scrapbook"]);
  });

  it("counts a factory user's own orders from the database's counts", () => {
    signedIn.role = "factory";
    renderPage();
    const tiles = Array.from(document.querySelectorAll(".stat"), (s) => s.textContent);
    // Open: received, accepted and in production, which leave out archived orders.
    expect(tiles).toEqual(["Open orders3", "In production2", "All orders4"]);
  });

  it("shows the count blocks I chose, in my order", () => {
    saved.layout = [{ id: "counts", tiles: ["open_leads", "users", "gone", "orders"] }];
    renderPage();
    const tiles = Array.from(document.querySelectorAll(".stat"), (s) => s.textContent);
    expect(tiles).toEqual(["Open leads3", "Users7", "Orders12"]);
  });

  it("moves, removes and adds count blocks while customizing", async () => {
    saved.layout = [{ id: "counts", tiles: ["orders", "open_leads"] }];
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    const blocks = screen.getByRole("list", { name: "Counts blocks" });
    expect(within(blocks).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["⠿Orders←→×", "⠿Open leads←→×"]);
    await user.click(screen.getByRole("button", { name: "Move Open leads back" }));
    await user.click(screen.getByRole("button", { name: "Remove Orders" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Add a block" }), "Users");
    await user.click(screen.getByRole("button", { name: "Done" }));
    const counts = rpc.mock.calls[0][1].layout.find((b: { id: string }) => b.id === "counts");
    expect(counts.tiles).toEqual(["open_leads", "users"]);
  });
});
