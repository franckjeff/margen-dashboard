import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { DashboardPage } from "./DashboardPage";

const signedIn = vi.hoisted(() => ({ userId: "me", role: "admin", firstName: "Me" }));
const saved = vi.hoisted(() => ({ layout: null as unknown }));
const rpc = vi.hoisted(() => vi.fn());
const dashboardNotes = vi.hoisted(() => ({ notes: [] as unknown[] }));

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
vi.mock("./AppErrors", () => ({ AppErrorsBadge: () => <section>Errors section</section> }));
vi.mock("./Counts", () => ({
  Counts: ({ tiles }: { tiles?: string[] }) => <section>Counts section{tiles ? `: ${tiles.join(" ")}` : ""}</section>,
  counterTiles: () => [
    { id: "tasks", label: "My tasks" },
    { id: "projects", label: "Open projects" },
    { id: "users", label: "Users" },
  ],
}));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useDashboardLayout: () => ({ data: saved.layout, isPending: false, isError: false }),
  useDashboardNotes: () => ({ data: { notes: dashboardNotes.notes, total: dashboardNotes.notes.length }, isPending: false, isError: false }),
  useMyMentions: () => ({ data: [], isPending: false, isError: false }),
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
    return ["Counts", "Tasks", "Projects", "Meetings", "Flow", "Scrapbook", "Errors"].find((s) => text.includes(`${s} section`)) ?? (text.includes("Mentions") ? "Mentions" : text.includes("Notes") ? "Notes" : text.includes("Quote of the day") ? "Quote" : text.includes("Welcome back") ? "Welcome" : text.includes("Create an order") ? "Actions" : text.includes("Submit an order") || text.includes("Create a task") ? "Actions" : "?");
  });

beforeEach(() => {
  rpc.mockReset();
  saved.layout = null;
  dashboardNotes.notes = [];
  signedIn.role = "admin";
});

describe("Dashboard layout", () => {
  it("shows the usual layout when nothing is saved", () => {
    renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Actions", "Counts", "Mentions", "Projects", "Tasks", "Meetings", "Flow", "Scrapbook", "Notes", "Errors"]);
    // The action bar's button does what Add does on New.
    expect(screen.getByRole("link", { name: "Create an order" })).toHaveAttribute("href", "/order");
    expect(screen.getByRole("link", { name: "Create a task" })).toHaveAttribute("href", "/tasks/new");
    expect(screen.queryByRole("link", { name: "Upload an order" })).not.toBeInTheDocument();
    // Welcome back and the quote sit side by side.
    expect(screen.getByText("Quote of the day").closest(".dash-block")).toHaveClass("half");
    // So do My projects and Upcoming tasks.
    expect(screen.getByText("Tasks section").closest(".dash-block")).toHaveClass("half");
    expect(screen.getByText("Projects section").closest(".dash-block")).toHaveClass("half");
    expect(screen.getByText("Flow section").closest(".dash-block")).not.toHaveClass("half");
  });

  it("follows the saved layout: order, hidden sections and half widths", () => {
    saved.layout = [{ id: "notes", half: true }, { id: "tasks", half: true }, { id: "welcome", hidden: true }, { id: "errors", hidden: true }];
    renderPage();
    // The quote and the actions weren't in the saved layout: they go where they usually are, after Welcome back.
    expect(order()).toEqual(["Notes", "Tasks", "Quote", "Actions", "Counts", "Mentions", "Projects", "Meetings", "Flow", "Scrapbook"]);
    expect(screen.getByText("Tasks section").closest(".dash-block")).toHaveClass("half");
    expect(screen.queryByText("Welcome back")).not.toBeInTheDocument();
  });

  it("shows Counts again in a layout saved before it was removed", () => {
    saved.layout = [{ id: "counts", tiles: ["orders", "open_leads"] }, { id: "notes" }];
    renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Actions", "Counts", "Mentions", "Projects", "Tasks", "Meetings", "Flow", "Scrapbook", "Notes", "Errors"]);
  });

  it("customizes it: moves, removes and halves sections, then saves", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    await user.click(screen.getByRole("button", { name: "Move Scrapbook up" }));
    await user.click(screen.getByRole("button", { name: "Remove App errors" }));
    await user.click(screen.getByRole("button", { name: "Half width: Upcoming meetings" }));
    await user.click(screen.getByRole("button", { name: "Half width: Quote of the day" }));
    // Removed sections leave the Dashboard and wait under Add a section, to be added back.
    expect(screen.queryByRole("button", { name: "Remove App errors" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Add a section" })).getByRole("button", { name: "Add App errors" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(rpc).toHaveBeenCalledWith("set_my_dashboard_layout", {
      layout: [
        { id: "welcome", hidden: false, half: true },
        { id: "quote", hidden: false, half: false },
        { id: "actions", hidden: false, half: false },
        { id: "counts", hidden: false, half: false },
        { id: "mentions", hidden: false, half: false },
        { id: "projects", hidden: false, half: true },
        { id: "tasks", hidden: false, half: true },
        { id: "meetings", hidden: false, half: true },
        { id: "scrapbook", hidden: false, half: false },
        { id: "flow", hidden: false, half: false },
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
    expect(order()).toEqual(["Welcome", "Quote", "Actions"]);
    expect(screen.getByRole("link", { name: "Submit an order" })).toHaveAttribute("href", "/order");
    expect(screen.queryByRole("link", { name: "Create an order" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create a task" })).not.toBeInTheDocument();
  });

  it("gives Marketing and Designer users Notes, and clubs none", () => {
    signedIn.role = "marketing";
    const { unmount } = renderPage();
    expect(order()).toContain("Notes");
    // The Scrapbook is for admins, Marketing and Dealers only.
    expect(order()).toContain("Scrapbook");
    unmount();
    signedIn.role = "designer";
    const designer = renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Counts", "Mentions", "Tasks", "Meetings", "Notes"]);
    expect(screen.queryByRole("link", { name: "Create a task" })).not.toBeInTheDocument();
    designer.unmount();
    // Athletes have the tasks given to them; Dealers have their meetings.
    signedIn.role = "athlete";
    const athlete = renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Counts", "Tasks"]);
    athlete.unmount();
    signedIn.role = "dealer";
    const dealer = renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Actions", "Counts", "Tasks", "Meetings", "Scrapbook"]);
    expect(screen.queryByRole("link", { name: "Submit an order" })).not.toBeInTheDocument();
    dealer.unmount();
    signedIn.role = "club";
    renderPage();
    expect(order()).not.toContain("Notes");
  });

  it("moves, removes and adds back each counter on its own inside Counts", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Customize" }));
    const counters = () => within(screen.getByRole("list", { name: "Counters" })).getAllByRole("listitem").map((li) => li.textContent?.replace(/[⠿←→×]/g, "").trim());
    expect(counters()).toEqual(["My tasks", "Open projects", "Users"]);
    await user.click(screen.getByRole("button", { name: "Move Users left" }));
    await user.click(screen.getByRole("button", { name: "Remove My tasks" }));
    expect(counters()).toEqual(["Users", "Open projects"]);
    expect(within(screen.getByRole("group", { name: "Add a counter" })).getByRole("button", { name: "Add My tasks" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    const layout = (rpc.mock.calls.at(-1)![1] as { layout: { id: string; tiles?: string[] }[] }).layout;
    expect(layout.find((b) => b.id === "counts")?.tiles).toEqual(["!tasks", "users", "projects"]);
  });

  it("gives factory users their own sections, without meetings", async () => {
    signedIn.role = "factory";
    const user = userEvent.setup();
    renderPage();
    expect(order()).toEqual(["Welcome", "Quote", "Counts", "Tasks", "Flow", "Notes"]);
    await user.click(screen.getByRole("button", { name: "Customize" }));
    const bars = [...document.querySelectorAll(".dash-block-bar")].flatMap((bar) => within(bar as HTMLElement).getAllByRole("button", { name: /^Remove / }));
    expect(bars.map((b) => b.getAttribute("aria-label"))).toEqual(["Remove Welcome back", "Remove Quote of the day", "Remove Counts", "Remove Upcoming tasks", "Remove Orders by status", "Remove Notes"]);
  });

  it("shows what each note is about, with a Reply that opens it ready to answer", () => {
    signedIn.role = "marketing";
    dashboardNotes.notes = [
      { id: "n1", task_id: "t1", body: "3 shirts, 2 hats", created_at: "2026-12-16T02:09:41Z", created_by: "franck", author_name: "Franck Tetard", task: { title: "Check for branded boxes", number: 7 }, mentions: [] },
    ];
    renderPage();
    expect(screen.getByRole("link", { name: "Check for branded boxes" })).toHaveAttribute("href", "/tasks/7");
    expect(screen.getByRole("link", { name: "Reply" })).toHaveAttribute("href", "/tasks/7?reply=n1");
  });

  it("shows the newest 5 notes, and the rest with View all", async () => {
    signedIn.role = "marketing";
    dashboardNotes.notes = Array.from({ length: 7 }, (_, i) => ({
      id: `n${i}`, task_id: `t${i}`, body: `Note ${i}`, created_at: "2026-12-16T02:09:41Z", created_by: "franck", author_name: "Franck Tetard", task: { title: `Task ${i}`, number: i }, mentions: [],
    }));
    const user = userEvent.setup();
    renderPage();
    const shown = () => screen.getAllByRole("link", { name: /^Task \d$/ }).length;
    expect(shown()).toBe(5);
    await user.click(screen.getByRole("button", { name: "View all (7)" }));
    expect(shown()).toBe(7);
    expect(screen.queryByRole("button", { name: /View all/ })).not.toBeInTheDocument();
  });
});
