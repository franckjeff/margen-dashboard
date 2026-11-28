import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NoticeProvider } from "../../components/Notice";
import { resetUiState } from "../../lib/uiState";
import { addDays, weekStart } from "./availability";
import { AvailabilityPage } from "./AvailabilityPage";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin" }) }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    rpc: async (name: string, args: object) => {
      rpc(name, args);
      return { data: null, error: null };
    },
  },
}));

// Next Monday: I'm free 10:00-12:00, Alex 11:00-13:00.
const monday = weekStart(1);
const at = (hour: number) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), hour).toISOString();
const blocks = [
  { id: "b1", user_id: "me", starts_at: at(10), ends_at: at(12) },
  { id: "b2", user_id: "alex", starts_at: at(11), ends_at: at(13) },
];
const person = { muted_email_kinds: [], factory_id: null, organization_id: null, created_at: "2026-11-01T00:00:00Z", disabled_at: null, last_sign_in_at: null };
const users = [
  { ...person, id: "me", email: "me@example.com", first_name: "Me", last_name: "Myself", role: "admin" },
  { ...person, id: "alex", email: "alex@example.com", first_name: "Alex", last_name: "Sample", role: "admin" },
  { ...person, id: "factory", email: "f@example.com", first_name: "Fay", last_name: "Factory", role: "factory" },
];

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useAvailability: () => ({ data: blocks, isPending: false, isError: false }),
  useUsers: () => ({ data: users, isPending: false, isError: false }),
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
});

describe("Availability", () => {
  it("lists the times that suit me and the other admin", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByRole("combobox", { name: "Compare with" })).toHaveDisplayValue("With Alex Sample");
    expect(screen.queryByRole("option", { name: "With Fay Factory" })).not.toBeInTheDocument();
    const matches = screen.getByRole("heading", { name: "Times that work" }).closest("section")!;
    expect(within(matches).getAllByRole("listitem")).toHaveLength(1);
    expect(within(matches).getByRole("listitem")).toHaveTextContent(/11:00\sAM – 12:00\sPM\s*1 h$/);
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

  it("shows whose free times each half hour has", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    const day = monday.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    expect(screen.getByRole("gridcell", { name: `${day} 10:00 AM, you're free` })).toHaveClass("mine");
    expect(screen.getByRole("gridcell", { name: `${day} 11:00 AM, you're free, Alex Sample is free` })).toHaveClass("both");
    expect(screen.getByRole("gridcell", { name: `${day} 12:00 PM, Alex Sample is free` })).toHaveClass("theirs");
  });

  it("saves the whole week when I mark another half hour", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Next week" }));
    const day = monday.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    screen.getByRole("gridcell", { name: `${day} 7:00 AM` }).focus();
    await user.keyboard("{Enter}");
    expect(rpc).toHaveBeenCalledWith("set_my_availability", {
      from_time: monday.toISOString(),
      to_time: addDays(monday, 7).toISOString(),
      blocks: [
        { starts_at: at(7), ends_at: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), 7, 30).toISOString() },
        { starts_at: at(10), ends_at: at(12) },
      ],
    });
  });
});
