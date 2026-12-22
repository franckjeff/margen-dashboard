import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { resetUiState } from "../../lib/uiState";
import { MemoryRouter } from "react-router";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeProvider } from "../../components/Notice";
import type { RaceEvent } from "../../data/queries";
import { EventsPage, today } from "./EventsPage";

let signedIn = { userId: "me", role: "admin" };
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));

const done = (data: unknown) => ({ data, isPending: false, isError: false, isSuccess: true, status: "success" });
const event = (id: string, name: string, event_date: string, extra: Partial<RaceEvent> = {}): RaceEvent => ({
  id,
  name,
  event_date,
  state: null,
  country: null,
  created_by: null,
  created_at: "2026-11-30T09:00:00Z",
  attending: 0,
  athleteIds: [],
  ...extra,
});
let events: RaceEvent[] = [];
let athletes: { id: string; first_name?: string; last_name?: string }[] = [];
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useEvents: () => done(events),
  useAthletes: () => done(athletes),
  useEventAthletes: () => done([]),
}));

const show = (id?: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <ConfirmProvider>
          <MemoryRouter>
            <EventsPage id={id} />
          </MemoryRouter>
        </ConfirmProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  resetUiState();
  events = [
    event("past", "Old race", "2020-05-01", { attending: 1 }),
    event("next", "Molokai Hoe", "2999-10-10", { state: "Hawaii", country: "United States", attending: 3 }),
    event("mine", "Dealer race", "2999-11-01", { created_by: "me" }),
  ];
});

describe("Events", () => {
  it("splits the list into upcoming and past events", () => {
    signedIn = { userId: "me", role: "admin" };
    show();
    const headings = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headings).toContain("Upcoming 2");
    expect(headings).toContain("Past 1");
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Athletes/ })).toBeInTheDocument();
  });

  it("shows dealers the events but not who goes, and no Delete", () => {
    signedIn = { userId: "me", role: "dealer" };
    show();
    expect(screen.getByRole("link", { name: "Molokai Hoe" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /Athletes|Going/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add" })).toHaveAttribute("href", "/events/new");
  });

  it("lets a dealer edit only the events they added", () => {
    signedIn = { userId: "me", role: "dealer" };
    show("mine");
    expect(screen.getByRole("link", { name: "Edit" })).toBeInTheDocument();
  });

  it("doesn't let a dealer edit someone else's event", () => {
    signedIn = { userId: "me", role: "dealer" };
    show("next");
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Athletes going/)).not.toBeInTheDocument();
  });

  it("shows an athlete whether they're going", () => {
    signedIn = { userId: "me", role: "athlete" };
    show("next");
    expect(within(screen.getByRole("heading", { name: "Are you going?" }).parentElement!).getByText(/linked to an athlete page/)).toBeInTheDocument();
  });

  it("lets an athlete say on the list whether they're going", () => {
    signedIn = { userId: "me", role: "athlete" };
    athletes = [{ id: "a1" }];
    show();
    // The athlete sees only their own sign-up, so "attending" is 1 when they're going.
    expect(screen.getByRole("button", { name: "I'm not going to Molokai Hoe" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm going to Dealer race" })).toBeInTheDocument();
    athletes = [];
  });

  it("filters by country, region, month and athlete", async () => {
    signedIn = { userId: "me", role: "admin" };
    athletes = [
      { id: "a1", first_name: "Kai", last_name: "Lenny" },
      { id: "a2", first_name: "Ana", last_name: "Lopes" },
    ];
    events = [
      event("hi", "Molokai Hoe", "2999-10-10", { state: "Hawaii", country: "United States", attending: 1, athleteIds: ["a1"] }),
      event("ca", "Catalina Classic", "2999-08-20", { state: "California", country: "United States" }),
      event("fj", "Fiji Cup", "2999-10-02", { country: "Fiji", attending: 1, athleteIds: ["a2"] }),
    ];
    const user = userEvent.setup();
    show();
    const shown = () => screen.getAllByRole("link").map((l) => l.textContent).filter((t) => /Hoe|Classic|Cup/.test(t ?? "")).sort();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "United States");
    expect(shown()).toEqual(["Catalina Classic", "Molokai Hoe"]);
    // Only the chosen country's regions are offered.
    expect(within(screen.getByRole("combobox", { name: "Filter by region" })).getAllByRole("option").map((o) => o.textContent)).toEqual(["All regions", "California", "Hawaii", "No region"]);
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by region" }), "Hawaii");
    expect(shown()).toEqual(["Molokai Hoe"]);
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "All countries");
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by region" }), "All regions");
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by month" }), "2999-10");
    expect(shown()).toEqual(["Fiji Cup", "Molokai Hoe"]);
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by athlete" }), "Ana Lopes");
    expect(shown()).toEqual(["Fiji Cup"]);
    athletes = [];
  });

  it("offers no athlete filter to dealers or athletes", () => {
    signedIn = { userId: "me", role: "dealer" };
    show();
    expect(screen.getByRole("combobox", { name: "Filter by country" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Filter by athlete" })).not.toBeInTheDocument();
  });

  it("works out today in the user's own time zone", () => {
    expect(today(new Date(2026, 10, 30, 23, 30))).toBe("2026-11-30");
  });
});
