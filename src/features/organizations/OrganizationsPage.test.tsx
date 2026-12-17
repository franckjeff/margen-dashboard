import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import type { Order, Organization } from "../../data/queries";
import { resetUiState } from "../../lib/uiState";
import { OrganizationsPage } from "./OrganizationsPage";

// The counts are the database's (see the list_summaries migration).
const org = (id: string, name: string, counts: Partial<Organization> = {}): Organization => ({
  id,
  name,
  currency: "USD",
  recipient_name: null,
  ship_to_contact_id: null,
  recipient_phone: null,
  address_line1: null,
  address_line2: null,
  city: null,
  postal_code: null,
  state: null,
  country: null,
  created_at: "2026-11-01",
  contacts: [],
  order_count: 0,
  open_order_count: 0,
  account_count: 0,
  organization_order_count: null,
  organization_open_order_count: null,
  organization_account_count: null,
  ...counts,
});

// "open" has an order still going; "done" only cancelled and archived ones; "users" a club account; "empty" nothing.
// "open" also has a default contact with an email, so it isn't missing anything.
const ORGS = [
  org("done", "Done Club", { order_count: 2 }),
  org("empty", "Empty Club"),
  {
    // Open Club has all it needs and an address, so nothing is missing.
    ...org("open", "Open Club", { order_count: 1, open_order_count: 1, recipient_name: "Ann", recipient_phone: "1", address_line1: "1 Beach Rd", city: "Kona" }),
    contacts: [{ id: "c1", first_name: "Ann", last_name: "Lee", email: "ann@example.com", phone: null, whatsapp: false, city: null, country: null, is_default: true }],
  },
  org("users", "Users Club", { account_count: 1 }),
];
const OPEN_ORDERS = [{ id: "o1", margen_order_id: "o1", organization_id: "open", order_status: "received", archived_at: null } as Order];

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin", email: "me@example.com", firstName: "Me" }) }));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useOrganizations: () => ({ data: ORGS, isPending: false, isError: false }),
  useOrdersOf: (_: string, id: string) => ({ data: id === "open" ? OPEN_ORDERS : [], isPending: false, isError: false }),
  useNotesAbout: () => ({ data: [], isPending: false, isError: false }),
  // Kai already signs in as a club user, for another organization.
  useContacts: () => ({
    data: [{ id: "kai", first_name: "Kai", last_name: "Nalu", email: "kai@example.com", phone: "1", athlete: null, organizations: [], factories: [] }],
    isPending: false,
    isError: false,
  }),
  useUsers: () => ({
    data: [
      { id: "u-ann", role: "club", contact_id: "c1", organization_id: "open", disabled_at: null },
      { id: "u-kai", role: "club", contact_id: "kai", organization_id: "other", disabled_at: null },
    ],
    isPending: false,
    isError: false,
  }),
  countNotes: async () => 0,
}));

// Records which organizations the page asks the database to delete.
const deleted: string[] = [];
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    from: () => ({
      delete: () => ({ eq: (_: string, id: string) => ({ select: async () => (deleted.push(id), { data: [{ id }], error: null }) }) }),
    }),
  },
}));

const renderPage = (path = "/organizations") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter initialEntries={[path]}>
          <NoticeBar />
          <Routes>
            <Route path="/organizations" element={<OrganizationsPage />} />
            <Route path="/organizations/:id" element={<OrganizationsPage id={path.split("/")[2]} />} />
          </Routes>
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("Organizations page", () => {
  beforeEach(() => {
    resetUiState();
    deleted.length = 0;
  });

  it("is added with Add, in a window", () => {
    renderPage("/organizations/new");
    expect(screen.getByRole("link", { name: "Add" })).toHaveAttribute("href", "/organizations/new");
    const dialog = screen.getByRole("dialog", { name: "Add organization" });
    expect(dialog).toContainElement(screen.getByRole("button", { name: "Add organization" }));
  });

  it("asks for the organization, the person there, and whether they sign in, like a factory", async () => {
    const user = userEvent.setup();
    renderPage("/organizations/new");
    const dialog = screen.getByRole("dialog", { name: "Add organization" });
    expect(dialog).toHaveTextContent("The organization");
    expect(dialog).toHaveTextContent("Who do you deal with there?");
    expect(screen.getByRole("checkbox", { name: /Let them sign in to the Dashboard/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Someone else signs in instead" }));
    expect(screen.getByRole("group", { name: "Who signs in instead" })).toBeInTheDocument();
  });

  it("can take the person's own address too, copied from the organization's in one click", async () => {
    const user = userEvent.setup();
    renderPage("/organizations/new");
    const dialog = screen.getByRole("dialog", { name: "Add organization" });
    const lines = () => screen.getAllByRole("textbox", { name: /Address line 1/ });
    await user.type(lines()[0], "1 Reef Road");
    expect(screen.queryByRole("group", { name: /Their address/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add their address" }));
    expect(screen.getByRole("group", { name: /Their address/ })).toBeInTheDocument();
    expect(lines()).toHaveLength(2);
    expect(lines()[1]).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Same as the address above" }));
    expect(lines()[1]).toHaveValue("1 Reef Road");
    await user.click(screen.getByRole("button", { name: "No address for them" }));
    expect(lines()).toHaveLength(1);
    expect(dialog).toContainElement(screen.getByRole("button", { name: "Add their address" }));
  });

  it("can choose someone already in the Dashboard, whose club sign-in then covers it too", async () => {
    const user = userEvent.setup();
    renderPage("/organizations/new");
    await user.click(screen.getByRole("button", { name: "Choose someone already in the Dashboard" }));
    expect(screen.queryByRole("textbox", { name: /First name/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("combobox", { name: /Someone already in the Dashboard/ }));
    await user.click(screen.getByRole("option", { name: /Kai Nalu/ }));
    const dialog = screen.getByRole("dialog", { name: "Add organization" });
    expect(dialog).toHaveTextContent("Kai Nalu already signs in to the Dashboard, so they'll see this organization's orders too.");
    expect(screen.queryByRole("checkbox", { name: /Let them sign in/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add someone new instead" }));
    expect(screen.getByRole("checkbox", { name: /Let them sign in/ })).toBeChecked();
  });

  it("won't tick one with orders still going, or with club accounts linked", () => {
    renderPage();
    expect(screen.getByLabelText("Select Open Club")).toBeDisabled();
    expect(screen.getByLabelText("Select Open Club")).toHaveAttribute("title", expect.stringMatching(/1 order that isn't cancelled or archived/));
    expect(screen.getByLabelText("Select Users Club")).toBeDisabled();
    expect(screen.getByLabelText("Select Users Club")).toHaveAttribute("title", expect.stringMatching(/1 club account linked/));
    expect(screen.getByLabelText("Select Done Club")).toBeEnabled();
    expect(screen.getByLabelText("Select Empty Club")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("deletes the ticked ones after confirming, saying the cancelled and archived orders keep the name", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderPage();
    await user.click(screen.getByLabelText("Select all organizations shown that can be deleted"));
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(confirm.mock.calls[0][0]).toMatch(/Delete 2 organizations\?/);
    expect(confirm.mock.calls[0][0]).toMatch(/2 cancelled or archived orders are kept, with the organization's name/);
    await waitFor(() => expect(deleted).toEqual(["done", "empty"]));
    expect(await screen.findByText("Deleted 2 organizations.")).toBeInTheDocument();
    confirm.mockRestore();
  });

  it("deletes nothing when the confirmation is cancelled", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPage();
    await user.click(screen.getByLabelText("Select Empty Club"));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleted).toEqual([]);
    confirm.mockRestore();
  });

  it("only counts ticked ones the search still shows", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByLabelText("Select Done Club"));
    await user.click(screen.getByLabelText("Select Empty Club"));
    await user.type(screen.getByRole("searchbox"), "empty");
    expect(screen.getByText("1 selected")).toBeInTheDocument();
  });

  it("marks the ones with nobody with a warning sign", () => {
    renderPage();
    expect(screen.getByTestId("organization-warning-empty")).toHaveAttribute("title", expect.stringContaining("Nobody yet - Add the person you deal with there, under People."));
    expect(screen.getByTestId("organization-warning-empty")).toHaveClass("needed");
    expect(screen.queryByTestId("organization-warning-open")).not.toBeInTheDocument();
  });

  it("says on its page what's missing, and nothing when it has it all", () => {
    const { unmount } = renderPage("/organizations/empty");
    const missing = screen.getByRole("region", { name: "Missing information" });
    expect(missing).toHaveTextContent("Nobody yet - Add the person you deal with there, under People.");
    unmount();
    renderPage("/organizations/open");
    expect(screen.queryByRole("region", { name: "Missing information" })).not.toBeInTheDocument();
  });

  it("starts an order for it from its Orders section", () => {
    renderPage("/organizations/open");
    expect(screen.getByRole("link", { name: "Create an order" })).toHaveAttribute("href", "/customs/new?organization=open");
  });

  it("can't be deleted from its own page while it has orders still going", () => {
    renderPage("/organizations/open");
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });
});
