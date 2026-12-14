import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NoticeProvider } from "../../components/Notice";
import { resetUiState } from "../../lib/uiState";
import { addDays, weekStart } from "./availability";
import { AvailabilityPage } from "./AvailabilityPage";

const rpc = vi.hoisted(() => vi.fn());
const write = vi.hoisted(() => vi.fn());
const meetings = vi.hoisted(() => ({ list: [] as object[] }));
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin" }) }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    rpc: async (name: string, args: object) => {
      rpc(name, args);
      return { data: null, error: null };
    },
    from: (table: string) => ({
      insert: (row: object) => ({
        select: async () => {
          write("insert", table, row);
          return { data: [{ id: "new" }], error: null };
        },
      }),
      update: (row: object) => ({
        eq: (_: string, id: string) => ({
          select: async () => {
            write("update", table, id, row);
            return { data: [{ id }], error: null };
          },
        }),
      }),
    }),
  },
}));

// Next Monday: I'm free 10:00-12:00 either way, Alex 11:00-13:00 for a call, Sam 10:00-12:00 in person.
const monday = weekStart(1);
const at = (hour: number, minute = 0) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), hour, minute).toISOString();
const blocks = [
  { id: "b1", user_id: "me", starts_at: at(10), ends_at: at(12), kind: "either" },
  { id: "b2", user_id: "alex", starts_at: at(11), ends_at: at(13), kind: "call" },
  { id: "b3", user_id: "sam", starts_at: at(10), ends_at: at(12), kind: "in_person" },
];
const person = { muted_email_kinds: [], factory_id: null, organization_id: null, created_at: "2026-11-01T00:00:00Z", disabled_at: null, last_sign_in_at: null };
const users = [
  { ...person, id: "me", email: "me@example.com", first_name: "Me", last_name: "Myself", role: "admin" },
  { ...person, id: "alex", email: "alex@example.com", first_name: "Alex", last_name: "Sample", role: "admin" },
  { ...person, id: "sam", email: "sam@example.com", first_name: "Sam", last_name: "Sample", role: "marketing" },
  { ...person, id: "factory", email: "f@example.com", first_name: "Fay", last_name: "Factory", role: "factory" },
];

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useAvailability: () => ({ data: blocks, isPending: false, isError: false }),
  // Like the real list: active admin and Marketing users only.
  useMeetingPeople: () => ({
    data: users.filter((u) => (u.role === "admin" || u.role === "marketing") && !(u as { disabled_at?: string | null }).disabled_at),
    isPending: false,
    isError: false,
  }),
  useMeetings: () => ({ data: meetings.list, isPending: false, isError: false }),
}));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <AvailabilityPage />
      </NoticeProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  resetUiState();
  rpc.mockReset();
  write.mockReset();
  meetings.list = [];
});

const day = monday.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const matchesSection = () => screen.getByRole("heading", { name: "Times that work" }).closest("section")!;

describe("Availability", () => {
  it("lists the times that suit me and the person I choose, with how we can meet", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByText(/Choose who to meet/)).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Fay Factory" })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Add people" }), "Alex Sample");
    expect(screen.getByRole("button", { name: "Remove Alex Sample" })).toBeInTheDocument();
    const items = within(matchesSection()).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent(/11:00\sAM – 12:00\sPM\s*1 h\s*Propose\s*Call · both free$/);
  });

  it("offers the times all but one are free when nothing suits everyone", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Add people" }), "Everyone");
    const items = within(matchesSection()).getAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveTextContent(/10:00\sAM – 11:00\sAM.*In person · everyone but Alex Sample$/);
  });

  it("proposes a call in a time that works, with its link", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Add people" }), "Alex Sample");
    await user.click(screen.getByRole("button", { name: "Propose" }));
    const dialog = screen.getByRole("dialog", { name: "Propose a meeting" });
    expect(within(dialog).getByRole("button", { name: /In person/ })).toBeDisabled();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Length" }), "1 h");
    await user.type(within(dialog).getByRole("textbox", { name: /Call link/ }), "https://teams.example/x");
    await user.type(within(dialog).getByRole("textbox", { name: /Note/ }), "Orders for next month");
    await user.click(within(dialog).getByRole("button", { name: "Propose" }));
    expect(rpc).toHaveBeenCalledWith("propose_meeting", {
      title: "Catch-up",
      note: "Orders for next month",
      kind: "call",
      place: "",
      call_link: "https://teams.example/x",
      starts_at: at(11),
      ends_at: at(12),
      people: ["alex"],
    });
  });

  it("lets me accept a meeting I'm invited to, and doesn't offer its time again", async () => {
    meetings.list = [
      {
        id: "m1",
        proposed_by: "alex",
        title: "Plan the week",
        note: null,
        kind: "call",
        place: null,
        call_link: null,
        starts_at: at(11),
        ends_at: at(12),
        status: "on",
        sequence: 0,
        cancelled_by: null,
        created_at: at(8),
        updated_at: at(8),
        people: [{ user_id: "me", answer: "invited" }],
      },
    ];
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Add people" }), "Alex Sample");
    expect(screen.getByRole("heading", { name: "Waiting for your answer" })).toBeInTheDocument();
    expect(screen.getByText(/No times yet when you and Alex Sample are all free/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Accept" }));
    expect(rpc).toHaveBeenCalledWith("answer_meeting", { meeting_id: "m1", answer: "accepted" });
  });

  it("shows this week and the two after", async () => {
    const user = userEvent.setup();
    renderPage();
    const label = (d: Date) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    expect(screen.getByRole("heading", { level: 2, name: new RegExp(`^${label(weekStart(0))}`) })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Week after" }));
    expect(screen.getByRole("button", { name: "Week after" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { level: 2, name: `${label(weekStart(2))} – ${label(addDays(weekStart(2), 6))}` })).toBeInTheDocument();
  });

  it("shows how I can meet in each half hour, and who of the people I chose is free, by their initials", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByRole("gridcell", { name: `${day} 10:00 AM, you're free either way` })).toHaveClass("free-either");
    await user.selectOptions(screen.getByRole("combobox", { name: "Add people" }), "Alex Sample");
    expect(screen.getByRole("gridcell", { name: `${day} 11:00 AM, you're free either way, Alex Sample free for a call` })).toHaveClass("all");
    await user.selectOptions(screen.getByRole("combobox", { name: "Add people" }), "Sam Sample");
    const both = screen.getByRole("gridcell", { name: `${day} 11:00 AM, you're free either way, Alex Sample free for a call, Sam Sample free in person` });
    expect([...both.querySelectorAll(".who-free > span")].map((b) => [b.textContent, b.className])).toEqual([
      ["AS", "free-call"],
      ["SS", "free-in_person"],
    ]);
    expect(screen.getByRole("gridcell", { name: `${day} 12:00 PM, Alex Sample free for a call` })).not.toHaveClass("all");
  });

  it("saves the whole week, with each free time's kind, when I mark another half hour", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    await user.click(screen.getByRole("button", { name: /^Call$/ }));
    screen.getByRole("gridcell", { name: `${day} 7:00 AM` }).focus();
    await user.keyboard("{Enter}");
    expect(rpc).toHaveBeenCalledWith("set_my_availability", {
      from_time: monday.toISOString(),
      to_time: addDays(monday, 7).toISOString(),
      blocks: [
        { starts_at: at(7), ends_at: at(7, 30), kind: "call" },
        { starts_at: at(10), ends_at: at(12), kind: "either" },
      ],
    });
  });
});
