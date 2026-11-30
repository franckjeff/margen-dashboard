import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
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
  ...extra,
});
let events: RaceEvent[] = [];
let athletes: { id: string }[] = [];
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

  it("works out today in the user's own time zone", () => {
    expect(today(new Date(2026, 10, 30, 23, 30))).toBe("2026-11-30");
  });
});
