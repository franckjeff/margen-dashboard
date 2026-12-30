import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import type { Athlete } from "../../data/queries";
import { MyAthletePage } from "./MyAthletePage";

// What the database returns to an Athlete account: its own athlete, or nothing while it isn't linked.
let athletes: Athlete[] = [];
const done = (data: unknown) => ({ data, isPending: false, isError: false, isSuccess: true, status: "success" });
let signedIn: { userId: string; role: string; athleteId?: string } = { userId: "me", role: "athlete" };
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useAthletes: () => done(athletes),
  useAthleteRaces: () => done([{ event_id: "e1", event: { id: "e1", name: "Molokai Hoe", event_date: "2027-10-10", state: "Hawaii", country: "United States" } }]),
  useEvents: () => done([]),
}));

const show = (editing = false) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter>
          <MyAthletePage editing={editing} />
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

const KAI: Athlete = {
  id: "a1",
  first_name: "Kai",
  last_name: "Lenny",
  state: "Hawaii",
  country: "United States",
  created_at: "2026-11-01T09:00:00Z",
  date_of_birth: "1992-10-06",
  sponsors: ["Red Bull", "Naish"],
  top_size: "M",
  bottom_size: "32",
  jersey_name: "KAI",
  jersey_colors: "Black/ Red",
  contact_id: "c1",
  address_line1: "1 Beach Road",
  address_line2: null,
  city: "Paia",
  postal_code: "96779",
  whatsapp: true,
  phone: "+1 808 555 0100",
  email: "kai@example.com",
  social_handle: "@kai",
  disciplines: ["OC1", "SUP"],
  status: "active",
  clubs: ["Hawaiian Canoe Club"],
};

describe("My athlete page", () => {
  it("shows a Marketing user the athlete they're linked to, out of all they see", () => {
    signedIn = { userId: "me", role: "marketing", athleteId: "a1" };
    athletes = [{ ...KAI, id: "a0", first_name: "Ana" }, KAI];
    show();
    signedIn = { userId: "me", role: "athlete" };
    expect(screen.getByRole("heading", { level: 1, name: /Kai Lenny/ })).toBeInTheDocument();
  });

  it("says the account isn't linked yet when the database returns no athlete", () => {
    athletes = [];
    show();
    expect(screen.getByText(/isn't linked to an athlete page yet/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("shows the linked athlete's details, with Edit and no notes or Delete", () => {
    athletes = [KAI];
    show();
    expect(screen.getByRole("heading", { name: "Kai Lenny" })).toBeInTheDocument();
    expect(screen.getByText(/^Paia, Hawaii, \d+ years old$/)).toBeInTheDocument();
    // Each section has its own Edit, opening the same window, Clubs & sponsors included: athletes keep their own.
    for (const section of ["kit", "contact", "clubs and sponsors"])
      expect(screen.getByRole("link", { name: `Edit ${section}` })).toHaveAttribute("href", "/my-athlete/edit");
    expect(screen.getByText("Set by MARGEN")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByText(/notes/i)).not.toBeInTheDocument();
    for (const text of ["Hawaiian Canoe Club", "Red Bull, Naish", "OC1, SUP", "+1 808 555 0100", "KAI"]) expect(screen.getByText(text)).toBeInTheDocument();
    // The events they go to, which they add and remove themselves.
    const events = screen.getByRole("heading", { name: /^Events/ }).closest("section")!;
    expect(within(events).getByRole("link", { name: "Molokai Hoe" })).toHaveAttribute("href", "/events/e1");
    expect(screen.getByRole("heading", { name: "2027 season" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Molokai Hoe" })).toBeInTheDocument();
  });

  it("edits the details in a form", () => {
    athletes = [KAI];
    show(true);
    expect(screen.getByLabelText("First name")).toHaveValue("Kai");
    expect(screen.getByLabelText(/Country/)).toHaveValue("United States");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    // Their clubs and sponsors are theirs to change; their status is MARGEN's to set.
    expect(screen.getByLabelText(/Clubs/)).toHaveValue("Hawaiian Canoe Club");
    expect(screen.getByLabelText(/Sponsors/)).toHaveValue("Red Bull\nNaish");
    expect(screen.queryByLabelText("Status")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Top size/)).toHaveValue("M");
  });
});
