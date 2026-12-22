import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeProvider } from "../../components/Notice";
import type { RaceEvent } from "../../data/queries";
import { resetUiState } from "../../lib/uiState";
import { calendarMonth, layoutWeek, weeksOf } from "./calendarLayout";
import { EventCalendar } from "./EventCalendar";
import { EventsPage } from "./EventsPage";

let signedIn = { userId: "me", role: "admin" };
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));

const done = (data: unknown) => ({ data, isPending: false, isError: false, isSuccess: true, status: "success" });
const pending = { data: undefined, isPending: true, isError: false, isSuccess: false, status: "pending" };
const event = (id: string, name: string, event_date: string, extra: Partial<RaceEvent> = {}): RaceEvent => ({
  id, name, event_date, end_date: null, state: null, country: null, created_by: null, created_at: "2026-11-30T09:00:00Z",
  athleteIds: [], ...extra, attending: extra.athleteIds?.length ?? 0,
});
let events: RaceEvent[] = [];
let athletes: { id: string; first_name: string; last_name: string }[] = [];
let going: { event_id: string; athlete_id: string; first_name: string; last_name: string; home: string | null; small_photo_id?: string }[] = [];
let loading = false;
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useEvents: () => (loading ? pending : done(events)),
  useAthletes: () => done(athletes),
  useEventGoing: () => done(going),
  useEventAthletes: (id: string) =>
    done((events.find((e) => e.id === id)?.athleteIds ?? []).map((a) => ({ event_id: id, athlete_id: a, athlete: { ...athletes.find((x) => x.id === a)!, state: null, country: null } }))),
}));
vi.mock("../../lib/pictures", async (original) => ({
  ...(await original<typeof import("../../lib/pictures")>()),
  pictureLink: async (id: string) => `https://r2.test/${id}`,
}));
const calls: string[] = [];
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    from: (table: string) => ({
      insert: (row: object) => (calls.push(`${table} insert ${JSON.stringify(row)}`), Promise.resolve({ data: null, error: null })),
      delete: () => {
        const eqs: string[] = [];
        const q = {
          eq: (k: string, v: string) => (eqs.push(`${k}=${v}`), q),
          then: (ok: (r: object) => void) => (calls.push(`${table} delete ${eqs.join(" ")}`), ok({ data: null, error: null })),
        };
        return q;
      },
    }),
  },
}));

const Where = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const show = (at = "/events/calendar") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={[at]}>
            <Where />
            <Routes>
              <Route path="/events/calendar" element={<EventCalendar />} />
              <Route path="/events" element={<EventsPage />} />
              <Route path="/events/:id" element={<EventsPage id="long" />} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );
const heading = () => screen.getByRole("heading", { level: 2 }).textContent;
const chips = () => [...document.querySelectorAll(".cal-event .cal-name")].map((x) => x.textContent);
const where = () => document.querySelector("output")!.textContent;

beforeEach(() => {
  resetUiState();
  calls.length = 0;
  loading = false;
  signedIn = { userId: "me", role: "admin" };
  athletes = [
    { id: "a1", first_name: "Kai", last_name: "Lenny" },
    { id: "a2", first_name: "Ana", last_name: "Lopes" },
  ];
  going = [];
  events = [
    event("long", "Island Tour", "2027-01-30", { end_date: "2027-02-02", country: "Fiji", athleteIds: ["a1"] }),
    event("one", "Kaiwi Relay", "2027-01-10", { country: "United States", state: "Hawaii" }),
    event("two", "Suva Cup", "2027-01-12", { country: "Fiji" }),
    event("dec", "Last Race", "2027-12-31"),
  ];
});

describe("calendar layout", () => {
  it("stays in 2027, opening on this month or January", () => {
    expect(calendarMonth(null, "2026-12-22")).toBe("2027-01");
    expect(calendarMonth(null, "2027-05-03")).toBe("2027-05");
    expect(calendarMonth("2026-03", "2027-05-03")).toBe("2027-01");
    expect(calendarMonth("2028-03", "2027-05-03")).toBe("2027-12");
    expect(calendarMonth("nonsense", "2026-12-22")).toBe("2027-01");
  });
  it("starts weeks on Monday", () => {
    expect(weeksOf("2027-01")[0]).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weeksOf("2027-02")).toHaveLength(4);
    expect(weeksOf("2027-12").at(-1)).toContain("2027-12-31");
  });
  it("draws one bar across an event's days, cut at the month's edge, and counts what doesn't fit", () => {
    const week = weeksOf("2027-01").at(-1)!; // Jan 25 to 31
    const { bars } = layoutWeek(week, "2027-01", [events[0]]);
    expect(bars).toMatchObject([{ column: 5, span: 2, before: false, after: true }]);
    expect(layoutWeek(weeksOf("2027-02")[0], "2027-02", [events[0]]).bars).toMatchObject([{ column: 0, span: 2, before: true, after: false }]);
    const many = ["A", "B", "C", "D", "E"].map((n) => event(n, n, "2027-01-26"));
    const full = layoutWeek(week, "2027-01", many);
    expect(full.bars).toHaveLength(3);
    expect(full.more).toEqual([0, 2, 0, 0, 0, 0, 0]);
  });
});

describe("Events calendar", () => {
  it("shows a month at a time, with an event across two months in both, and stops at January and December", async () => {
    const user = userEvent.setup();
    show("/events/calendar?month=2027-01");
    expect(heading()).toBe("January 2027 · 3");
    expect(chips()).toContain("Island Tour");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(heading()).toBe("February 2027 · 1");
    expect(chips()).toEqual(["Island Tour"]);
    expect(where()).toBe("/events/calendar?month=2027-02");
    await user.selectOptions(screen.getByRole("combobox", { name: "Go to month" }), "2027-12");
    expect(chips()).toEqual(["Last Race"]);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("never shows a false 0 while loading", () => {
    loading = true;
    show("/events/calendar?month=2027-01");
    expect(heading()).toBe("January 2027");
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("opens a day's full list from +N more", async () => {
    events = ["A", "B", "C", "D"].map((n) => event(n, `Race ${n}`, "2027-01-26"));
    const user = userEvent.setup();
    show("/events/calendar?month=2027-01");
    await user.click(screen.getByRole("button", { name: /^1 more on/ }));
    const day = within(screen.getByRole("dialog"));
    expect(day.getAllByRole("button", { name: /^Race/ })).toHaveLength(4);
    await user.click(day.getByRole("button", { name: /^Race D/ }));
    expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Race D" })).toBeInTheDocument();
  });

  it("combines filters, keeps them between List and Calendar, and matches the list's month", async () => {
    const user = userEvent.setup();
    show("/events/calendar?month=2027-01");
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by country" }), "Fiji");
    expect(heading()).toBe("January 2027 · 2 of 3");
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by athlete" }), "Without athletes");
    expect(chips()).toEqual(["Suva Cup"]);
    await user.click(screen.getByRole("link", { name: "List" }));
    expect(where()).toBe("/events?country=Fiji&athletes=none");
    expect(screen.getByRole("combobox", { name: "Filter by month" })).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by month" }), "2027-01");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Events 3 of 4");
    await user.click(screen.getByRole("link", { name: "Calendar" }));
    expect(where()).toBe("/events/calendar?month=2027-01");
    expect(heading()).toBe("January 2027 · 3");
  });

  it("goes to an event's page and back to the same month and filters", async () => {
    const user = userEvent.setup();
    show("/events/calendar?month=2027-02&country=Fiji");
    await user.click(screen.getByRole("button", { name: /^Island Tour/ }));
    await user.click(screen.getByRole("link", { name: "Open the event's page" }));
    expect(where()).toBe("/events/long");
    await user.click(screen.getByRole("link", { name: /Events$/ }));
    expect(where()).toBe("/events/calendar?month=2027-02&country=Fiji");
  });

  it("lets an admin add and remove any athlete in the window", async () => {
    const user = userEvent.setup();
    show("/events/calendar?month=2027-01");
    await user.click(screen.getByRole("button", { name: /^Island Tour, .*, 1 athlete going$/ }));
    const w = within(screen.getByRole("dialog"));
    await user.selectOptions(w.getByRole("combobox", { name: "Athlete to add" }), "Ana Lopes");
    await user.click(w.getByRole("button", { name: "Add athlete" }));
    await user.click(w.getByRole("button", { name: "Remove Kai Lenny" }));
    expect(calls).toEqual(['event_athletes insert {"event_id":"long","athlete_id":"a2"}', "event_athletes delete event_id=long athlete_id=a1"]);
  });

  it("shows an athlete everyone going by name, without links, and sets only themselves", async () => {
    signedIn = { userId: "me", role: "athlete" };
    athletes = [{ id: "a1", first_name: "Kai", last_name: "Lenny" }];
    going = [
      { event_id: "long", athlete_id: "a2", first_name: "Ana", last_name: "Lopes", home: "fiji", small_photo_id: "small2" },
      { event_id: "long", athlete_id: "a1", first_name: "Kai", last_name: "Lenny", home: "hawaii" },
      { event_id: "two", athlete_id: "a2", first_name: "Ana", last_name: "Lopes", home: "fiji", small_photo_id: "small2" },
    ];
    const user = userEvent.setup();
    show("/events/calendar?month=2027-01");
    await user.click(screen.getByRole("button", { name: /^Island Tour, .*, 2 athletes going, you're going$/ }));
    const w = within(screen.getByRole("dialog"));
    expect(w.getByText("Ana Lopes")).toBeInTheDocument();
    expect(w.getByRole("img", { name: "Fiji flag" })).toBeInTheDocument();
    // Ana's small photo and Kai's initials, neither of them a link.
    await waitFor(() => expect(document.querySelector("img.photo-square")).toHaveAttribute("src", "https://r2.test/small2"));
    expect(w.getByText("KL")).toBeInTheDocument();
    expect(document.querySelector("a.athlete-thumb")).toBeNull();
    expect(w.getAllByRole("link").map((l) => l.textContent)).toEqual(["Open the event's page"]);
    expect(w.queryByRole("button", { name: /Remove|Add athlete/ })).toBeNull();
    await user.click(w.getByRole("button", { name: "I'm not going to Island Tour" }));
    expect(calls).toEqual(["event_athletes delete event_id=long athlete_id=a1"]);
    await user.click(w.getByRole("button", { name: "Close" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by athlete" }), "Only my events");
    expect(chips()).toEqual(["Island Tour"]);
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by athlete" }), "Ana Lopes");
    expect(chips()).toEqual(["Suva Cup", "Island Tour"]);
  });

  it("shows a dealer the events and nothing about who goes", async () => {
    signedIn = { userId: "me", role: "dealer" };
    athletes = [];
    const user = userEvent.setup();
    show("/events/calendar?month=2027-01");
    expect(screen.queryByRole("combobox", { name: "Filter by athlete" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Island Tour, [^,]*(, \d{4})?[^a]*$/ }));
    expect(within(screen.getByRole("dialog")).queryByText(/going/i)).toBeNull();
    expect(document.querySelector(".has-athletes")).toBeNull();
  });

  it("is a list by day on a phone, with a long event once", () => {
    const wide = window.matchMedia;
    window.matchMedia = ((media: string) => ({ matches: true, media, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    show("/events/calendar?month=2027-01");
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
    expect(chips()).toEqual(["Kaiwi Relay", "Suva Cup", "Island Tour"]);
    window.matchMedia = wide;
  });
});
