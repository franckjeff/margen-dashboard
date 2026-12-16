import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { resetUiState } from "../../lib/uiState";
import { ContactsPage } from "./ContactsPage";

// What the list asked the database for: its filter and whether it asked at all.
const asked: { filter: unknown; enabled: boolean }[] = [];
const ANN = { id: "ann", first_name: "Ann", last_name: "Lee", email: "ann@example.com", city: "Honolulu", state: "Hawaii", country: "United States", athlete: null, organizations: [], factories: [] };

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin", email: "me@example.com", firstName: "Me" }) }));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useUsers: () => ({ data: [], isPending: false, isError: false }),
  useContactPlaces: () => ({
    data: [
      { country: "United States", state: "Hawaii", contacts: 6 },
      { country: "United States", state: "California", contacts: 2 },
      { country: "French Polynesia", state: null, contacts: 4 },
    ],
    isPending: false,
    isError: false,
  }),
  useContactList: (filter: unknown, _search: string, _sort: unknown, enabled: boolean) => {
    asked.push({ filter, enabled });
    return { data: enabled ? { pages: [{ contacts: [ANN], total: 1 }] } : undefined, isPending: !enabled, isError: false, hasNextPage: false };
  },
}));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter>
          <ContactsPage />
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("Contacts list", () => {
  beforeEach(() => {
    resetUiState();
    asked.length = 0;
  });

  it("starts empty, asking for a filter, and asks the database for nothing", () => {
    renderPage();
    expect(screen.getByText("Choose a country, state or link, or search, to see contacts.")).toBeInTheDocument();
    expect(asked.every((a) => !a.enabled)).toBe(true);
    expect(screen.queryByText("Ann")).not.toBeInTheDocument();
  });

  it("offers the countries and their states, with how many contacts each has", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByRole("option", { name: "United States (8)" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Filter by country"), "United States");
    expect(screen.getByRole("option", { name: "Hawaii (6)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /No state/ })).not.toBeInTheDocument();
    expect(asked.at(-1)).toEqual({ filter: { country: "United States", state: "", linked: "" }, enabled: true });
    expect(screen.getByRole("link", { name: "Ann" })).toHaveAttribute("href", "/contacts/ann");
    expect(screen.getByText("Honolulu, Hawaii, United States")).toBeInTheDocument();
  });

  it("shows everyone on request, and Clear starts again", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Show all contacts" }));
    expect(asked.at(-1)?.enabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Choose a country, state or link, or search, to see contacts.")).toBeInTheDocument();
  });
});
