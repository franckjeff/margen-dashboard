import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { UpcomingMeetings, UpcomingTasks } from "./Upcoming";

const signedIn = vi.hoisted(() => ({ userId: "me", role: "admin" }));
const update = vi.hoisted(() => vi.fn());

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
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

const base = {
  description: null,
  order_id: null,
  order: null,
  created_by: "boss",
  created_by_name: "Sam Boss",
  completed_at: null,
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
  assignee: null,
};
// Twelve open tasks for me, due one after the other, then a done one and someone else's.
const tasks = [
  ...Array.from({ length: 12 }, (_, i) => ({
    ...base,
    id: `t${i}`,
    title: `Task ${i + 1}`,
    status: "todo",
    due_date: `2030-01-${String(i + 1).padStart(2, "0")}`,
    assignee_id: "me",
  })),
  { ...base, id: "done", title: "Finished", status: "done", due_date: "2029-12-01", assignee_id: "me" },
  { ...base, id: "other", title: "Someone else's", status: "todo", due_date: "2029-12-01", assignee_id: "ana" },
];
const meeting = {
  note: null,
  sequence: 0,
  answered_at: "2026-11-20T10:00:00Z",
  cancelled_by: null,
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
  ends_at: "2030-01-08T10:30:00Z",
};
const meetings = [
  // Going: shown. Not answered yet, or cancelled: not shown.
  { ...meeting, id: "m1", title: "Plan the week", proposed_by: "alex", kind: "call", status: "on", people: [{ user_id: "me", answer: "accepted" }], starts_at: "2030-01-08T10:00:00Z" },
  { ...meeting, id: "m2", title: "Not answered yet", proposed_by: "alex", kind: "call", status: "on", people: [{ user_id: "me", answer: "invited" }], starts_at: "2030-01-09T10:00:00Z" },
  { ...meeting, id: "m3", title: "Cancelled", proposed_by: "me", kind: "call", status: "cancelled", people: [{ user_id: "alex", answer: "accepted" }], starts_at: "2030-01-10T10:00:00Z" },
];
const users = [{ id: "alex", first_name: "Alex", last_name: "Sample", email: "alex@example.com", role: "admin" }];

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useTasks: () => ({ data: tasks, isPending: false, isError: false }),
  useMeetings: () => ({ data: meetings, isPending: false, isError: false }),
  useMeetingPeople: () => ({ data: users, isPending: false, isError: false }),
}));

const renderUpcoming = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter>
          <UpcomingTasks />
          <UpcomingMeetings />
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

const panel = (name: RegExp) => screen.getByRole("heading", { name }).closest("section")!;

beforeEach(() => {
  update.mockReset();
});

describe("Dashboard: upcoming", () => {
  it("lists my 10 open tasks due soonest, and says how many more there are", () => {
    renderUpcoming();
    const list = panel(/^Upcoming tasks/);
    const titles = within(list)
      .getAllByRole("listitem")
      .map((li) => within(li).getByRole("link").textContent);
    expect(titles).toEqual(Array.from({ length: 10 }, (_, i) => `Task ${i + 1}`));
    expect(within(list).getByRole("link", { name: "2 more on My tasks" })).toHaveAttribute("href", "/tasks");
  });

  it("marks a task done from the Dashboard", async () => {
    const user = userEvent.setup();
    renderUpcoming();
    await user.click(screen.getByRole("button", { name: "Mark Task 1 done" }));
    expect(update).toHaveBeenCalledWith("t0", { status: "done" });
  });

  it("shows only the meetings I'm going to, how and with whom", () => {
    renderUpcoming();
    const list = panel(/^Upcoming meetings/);
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByRole("listitem")).toHaveTextContent(/Plan the week\s*Call with Alex Sample/);
  });
});
