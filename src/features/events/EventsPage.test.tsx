import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { resetUiState } from "../../lib/uiState";
import { MemoryRouter } from "react-router";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeProvider } from "../../components/Notice";
import type { RaceEvent } from "../../data/queries";
import { eventProblem } from "./EventDateInputs";
import { today } from "./eventDates";
import { EventsPage } from "./EventsPage";

let signedIn: { userId: string; role: string; athleteId?: string } = { userId: "me", role: "admin" };
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));

const done = (data: unknown) => ({ data, isPending: false, isError: false, isSuccess: true, status: "success" });
const event = (id: string, name: string, event_date: string, extra: Partial<RaceEvent> = {}): RaceEvent => ({
  id,
  name,
  event_date,
  end_date: null,
  state: null,
  country: null,
  created_by: null,
  created_at: "2026-11-30T09:00:00Z",
  attending: 0,
  athleteIds: [],
  ...extra,
});
let events: RaceEvent[] = [];
let going: { event_id: string; athlete_id: string; first_name: string; last_name: string | null; home: string | null }[] = [];
let athletes: { id: string; first_name?: string; last_name?: string }[] = [];
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useEvents: () => done(events),
  useAthletes: () => done(athletes),
  useEventAthletes: () => done([]),
  useEventGoing: () => done(going),
}));

const show = (id?: string, at = "/events") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={[at]}>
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

  it("says what's next, and how many events have nobody going to those who choose", () => {
    events = [event("next", "Molokai Hoe", "2999-10-10", { attending: 0 }), event("late", "Late race", "2999-12-10", { attending: 2 })];
    signedIn = { userId: "me", role: "admin" };
    show();
    expect(screen.getByText(/^Next/)).toHaveTextContent(/Next: Molokai Hoe, in \d+ days\. 1 event coming up with nobody going\./);
    expect(screen.getByRole("link", { name: "1 event coming up" })).toHaveAttribute("href", "/events?athletes=none");
  });

  it("doesn't tell dealers how many have nobody going", () => {
    signedIn = { userId: "me", role: "dealer" };
    show();
    expect(screen.getByText(/^Next/)).toBeInTheDocument();
    expect(screen.queryByText(/nobody going/)).not.toBeInTheDocument();
  });

  it("shows dealers the events but not who goes, and no Delete", () => {
    signedIn = { userId: "me", role: "dealer" };
    show();
    expect(within(screen.getByRole("table")).getByRole("link", { name: "Molokai Hoe" })).toBeInTheDocument();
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
    going = [
      { event_id: "next", athlete_id: "a1", first_name: "Kai", last_name: "Lenny", home: "hawaii" },
      { event_id: "next", athlete_id: "a2", first_name: "Ana", last_name: "Lopes", home: null },
      { event_id: "mine", athlete_id: "a2", first_name: "Ana", last_name: "Lopes", home: null },
    ];
    show();
    // Everyone going is named; the buttons are about the athlete themselves.
    expect(screen.getByTitle("Kai Lenny, Ana Lopes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm not going to Molokai Hoe" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm going to Dealer race" })).toBeInTheDocument();
    athletes = [];
    going = [];
  });

  it("shows an event's dates and how many days it lasts, and finds it in each month it's on", async () => {
    signedIn = { userId: "me", role: "admin" };
    events = [
      event("long", "Channel Week", "2999-01-30", { end_date: "2999-02-02" }),
      event("one", "Sprint Day", "2999-03-05"),
      // Started long ago and still on: upcoming until its last day.
      event("on", "Endless Race", "2020-05-01", { end_date: `${new Date().getFullYear() + 1}-12-31` }),
    ];
    const user = userEvent.setup();
    show();
    const row = (name: string) => within(within(screen.getByRole("table")).getByRole("link", { name }).closest("tr")!);
    expect(row("Channel Week").getByText("4 days")).toBeInTheDocument();
    expect(row("Sprint Day").getByText("1 day")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toContain("Upcoming 3");
    for (const month of ["2999-01", "2999-02"]) {
      await user.selectOptions(screen.getByLabelText("Filter by month"), month);
      expect(within(screen.getByRole("table")).getByRole("link", { name: "Channel Week" }).closest("tr")).not.toHaveAttribute("hidden");
    }
  });

  it("works out the duration in the form, and refuses an end before the start", () => {
    signedIn = { userId: "me", role: "admin" };
    show("new");
    fireEvent.change(screen.getByLabelText(/Start date/), { target: { value: "2999-10-02" } });
    expect(screen.getByText("Duration: 1 day.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/End date/), { target: { value: "2999-10-05" } });
    expect(screen.getByText("Duration: 4 days.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/End date/), { target: { value: "2999-10-01" } });
    expect(screen.getByText("The end date is before the start date.")).toBeInTheDocument();
    expect(eventProblem({ name: "X", event_date: "2999-10-02", end_date: "2999-10-01" })).toMatch(/can't be before/);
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
    const shown = () => within(screen.getByRole("table")).getAllByRole("link").map((l) => l.textContent).filter((t) => /Hoe|Classic|Cup/.test(t ?? "")).sort();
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

  it("names the athletes going, then +N for the rest", () => {
    signedIn = { userId: "me", role: "admin" };
    athletes = [
      { id: "a1", first_name: "Kai", last_name: "Lenny" },
      { id: "a2", first_name: "Ana", last_name: "Lopes" },
      { id: "a3", first_name: "Tea", last_name: "Moana" },
    ];
    events = [event("hi", "Molokai Hoe", "2999-10-10", { attending: 3, athleteIds: ["a1", "a2", "a3"] })];
    show();
    const row = within(screen.getByRole("table")).getByRole("link", { name: "Molokai Hoe" }).closest("tr")!;
    expect(within(row).getByTitle("Kai Lenny, Ana Lopes, Tea Moana")).toHaveTextContent("Kai L., Ana L. +1");
    athletes = [];
  });

  describe("filters in the link", () => {
    const race = (id: string, name: string, date: string, country: string, going: string[] = []) =>
      event(id, name, date, { country, attending: going.length, athleteIds: going });
    beforeEach(() => {
      signedIn = { userId: "me", role: "admin" };
      athletes = [{ id: "a1", first_name: "Kai", last_name: "Lenny" }];
      events = [
        race("e1", "Waikato Sprint", "2999-03-07", "New Zealand", ["a1"]),
        race("e2", "Auckland Relay", "2999-03-21", "New Zealand"),
        race("e3", "Gold Coast Ocean", "2999-04-11", "Australia"),
        race("e4", "Sydney Harbour", "2999-03-14", "Australia", ["a1"]),
        race("e5", "Tahiti Va'a", "2999-05-02", "French Polynesia"),
      ];
    });
    afterEach(() => {
      athletes = [];
    });
    const names = () => within(screen.getByRole("table")).getAllByRole("link").map((l) => l.textContent ?? "").filter((t) => /Sprint|Relay|Ocean|Harbour|Va'a/.test(t)).sort();
    const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

    it("filters by country, month and Without athletes, alone and together, with X of the total in the heading", async () => {
      const user = userEvent.setup();
      show();
      expect(heading()).toBe("Events 5");
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "New Zealand");
      expect(names()).toEqual(["Auckland Relay", "Waikato Sprint"]);
      expect(heading()).toBe("Events 2 of 5");
      await user.click(screen.getByRole("button", { name: "Clear filters" }));
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by month" }), "2999-03");
      expect(names()).toEqual(["Auckland Relay", "Sydney Harbour", "Waikato Sprint"]);
      expect(heading()).toBe("Events 3 of 5");
      await user.click(screen.getByRole("button", { name: "Clear filters" }));
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by athlete" }), "Without athletes");
      expect(names()).toEqual(["Auckland Relay", "Gold Coast Ocean", "Tahiti Va'a"]);
      expect(heading()).toBe("Events 3 of 5");
      // All three together.
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "New Zealand");
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by month" }), "2999-03");
      expect(names()).toEqual(["Auckland Relay"]);
      expect(heading()).toBe("Events 1 of 5");
      // With athletes, and the search on top.
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by athlete" }), "With athletes");
      expect(names()).toEqual(["Waikato Sprint"]);
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "All countries");
      await user.type(screen.getByRole("searchbox", { name: "Search events" }), "sydney");
      expect(names()).toEqual(["Sydney Harbour"]);
      expect(heading()).toBe("Events 1 of 5");
      await user.clear(screen.getByRole("searchbox", { name: "Search events" }));
      // One click clears every filter.
      await user.click(screen.getByRole("button", { name: "Clear filters" }));
      expect(names()).toHaveLength(5);
      expect(heading()).toBe("Events 5");
      expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    });

    it("opens a shared link already filtered", () => {
      show(undefined, "/events?country=Australia&athletes=none");
      expect(names()).toEqual(["Gold Coast Ocean"]);
      expect(screen.getByRole("combobox", { name: "Filter by country" })).toHaveValue("Australia");
      expect(screen.getByRole("combobox", { name: "Filter by athlete" })).toHaveValue("none");
      expect(heading()).toBe("Events 1 of 5");
    });

    it("brings back the last filters when Events opens again with none in the link", async () => {
      const user = userEvent.setup();
      const first = show();
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "Australia");
      first.unmount();
      show();
      expect(names()).toEqual(["Gold Coast Ocean", "Sydney Harbour"]);
    });

    it("remembers a shared link's filters for the next time Events opens", () => {
      show(undefined, "/events?country=French%20Polynesia").unmount();
      show();
      expect(names()).toEqual(["Tahiti Va'a"]);
    });

    it("never lets a filter change widen what's ticked for Delete", async () => {
      const user = userEvent.setup();
      show();
      await user.click(screen.getByRole("checkbox", { name: "Select Gold Coast Ocean" }));
      await user.click(screen.getByRole("checkbox", { name: "Select Waikato Sprint" }));
      expect(screen.getByText("2 selected")).toBeInTheDocument();
      // Hiding Gold Coast unticks it…
      await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "New Zealand");
      expect(screen.getByText("1 selected")).toBeInTheDocument();
      // …so showing it again doesn't tick it back.
      await user.click(screen.getByRole("button", { name: "Clear filters" }));
      expect(screen.getByText("1 selected")).toBeInTheDocument();
      expect(screen.getByRole("checkbox", { name: "Select Gold Coast Ocean" })).not.toBeChecked();
      expect(screen.getByRole("checkbox", { name: "Select Waikato Sprint" })).toBeChecked();
    });
  });

  it("lets a Marketing user who is an athlete say they're going, and still choose who else goes", () => {
    signedIn = { userId: "me", role: "marketing", athleteId: "ath1" };
    athletes = [{ id: "ath0", first_name: "Ana", last_name: "Lee" }, { id: "ath1", first_name: "Kai", last_name: "Lenny" }];
    events = [event("next", "Molokai Hoe", "2999-10-10", { attending: 1, athleteIds: ["ath0"] }), event("own", "Own race", "2999-11-10", { attending: 1, athleteIds: ["ath1"] })];
    const { unmount } = show();
    expect(screen.getByRole("columnheader", { name: /Are you going/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I'm going to Molokai Hoe" })).toBeInTheDocument();
    // Theirs is the athlete they're linked to, not the first in the list.
    expect(screen.getByRole("button", { name: "I'm not going to Own race" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Only my events" })).toBeInTheDocument();
    unmount();
    show("next");
    expect(screen.getByRole("button", { name: "I'm going to Molokai Hoe" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add athlete" })).toBeInTheDocument();
  });

  it("asks a Marketing user who isn't an athlete nothing about going", () => {
    signedIn = { userId: "me", role: "marketing" };
    show();
    expect(screen.queryByRole("button", { name: /^I'm/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Only my events" })).not.toBeInTheDocument();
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
