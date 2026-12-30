import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { FactoriesPage } from "./FactoriesPage";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../../lib/supabase", async (original) => ({ ...(await original<object>()), supabase: { rpc } }));
vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "me", role: "admin" }) }));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  // "f2" has a default contact with an email, so it isn't missing anything; "f1" has no contacts, and an order in production.
  useFactories: () => ({
    data: [
      { id: "f1", name: "Ocean Factory", country: null, description: null, created_at: "2026-11-01", contacts: [], order_count: 1, open_order_count: 1 },
      {
        id: "f2",
        name: "Reef Factory",
        country: null,
        address_line1: "1 Road",
        city: "Shenzhen",
        description: null,
        created_at: "2026-11-01",
        contacts: [{ id: "c1", first_name: "Ann", last_name: "Lee", email: "ann@example.com", city: null, country: null, is_default: true }],
        order_count: 0,
        open_order_count: 0,
      },
    ],
    isPending: false,
    isError: false,
  }),
  useOrdersOf: (_: string, id: string) => ({
    data: id === "f1" ? [{ id: "o1", margen_order_id: "2026_1_TEST", factory_id: "f1", order_status: "in_production", archived_at: null }] : [],
    isPending: false,
    isError: false,
  }),
  useNotesAbout: () => ({ data: [], isPending: false, isError: false }),
  useContacts: () => ({ data: [], isPending: false, isError: false }),
  useStatusColors: () => ({ data: {} }),
  // Ann, Reef Factory's person, can sign in; Ocean Factory has nobody.
  useUsers: () => ({
    data: [{ id: "u1", role: "factory", factory_id: "f2", contact_id: "c1", disabled_at: null, email: "ann@example.com", first_name: "Ann", last_name: "Lee" }],
    isPending: false,
    isError: false,
  }),
}));

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
const renderPage = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter initialEntries={[path]}>
          <Where />
          <Routes>
            <Route path="/factories" element={<FactoriesPage />} />
            <Route path="/factories/new" element={<FactoriesPage id="new" />} />
            <Route path="/factories/f1" element={<FactoriesPage id="f1" />} />
            <Route path="/factories/f2" element={<FactoriesPage id="f2" />} />
          </Routes>
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("Factories page", () => {
  it("adds a factory with Add, in a window over the list", () => {
    renderPage("/factories/new");
    expect(screen.getByRole("link", { name: "Add" })).toHaveAttribute("href", "/factories/new");
    const dialog = screen.getByRole("dialog", { name: "Add factory" });
    expect(dialog).toContainElement(screen.getByRole("button", { name: "Add factory" }));
    // The list stays underneath.
    expect(screen.getByRole("link", { name: "Ocean Factory" })).toBeInTheDocument();
  });

  it("asks for the factory, the person there, and whether they sign in", async () => {
    const user = userEvent.setup();
    renderPage("/factories/new");
    const dialog = screen.getByRole("dialog", { name: "Add factory" });
    expect(dialog).toHaveTextContent("The factory");
    expect(dialog).toHaveTextContent("Who do you deal with there?");
    const signIn = screen.getByRole("checkbox", { name: /Let them sign in to the Dashboard/ });
    // Signing in takes an email.
    expect(signIn).toBeDisabled();
    await user.type(screen.getByLabelText(/^Email/), "li@example.com");
    expect(signIn).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Someone else signs in instead" }));
    expect(screen.getByRole("group", { name: "Who signs in instead" })).toBeInTheDocument();
  });

  it("adds a factory whose person has no email yet, without a sign-in", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: { factory_id: "f1", contact_id: "c9" }, error: null });
    renderPage("/factories/new");
    await user.type(screen.getByLabelText(/^Name/), "Reef Two");
    await user.type(screen.getByLabelText(/^First name/), "Li");
    await user.type(screen.getByLabelText(/^Last name/), "Wei");
    expect(screen.getByLabelText(/^Email/)).not.toBeRequired();
    await user.click(screen.getByRole("button", { name: "Add factory" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/factories/f1"));
    expect(rpc.mock.calls.filter(([name]) => String(name).startsWith("add_"))).toHaveLength(1);
    expect(rpc).toHaveBeenCalledWith("add_factory", expect.objectContaining({ name: "Reef Two", person: expect.objectContaining({ first_name: "Li", email: "" }) }));
  });

  it("closes the window with ×, back to the list", async () => {
    const user = userEvent.setup();
    renderPage("/factories/new");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/factories");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("marks the ones with nobody, or nobody who can sign in, with a warning sign", () => {
    renderPage("/factories");
    expect(screen.getByTestId("factory-warning-f1")).toHaveAttribute("title", expect.stringContaining("Nobody yet - Add the person you deal with there, under People."));
    expect(screen.getByTestId("factory-warning-f1")).toHaveAttribute("title", expect.stringContaining("Nobody can sign in"));
    expect(screen.getByTestId("factory-warning-f1")).toHaveClass("needed");
    expect(screen.queryByTestId("factory-warning-f2")).not.toBeInTheDocument();
  });

  it("says on its page what's missing, and nothing when it has it all", () => {
    const { unmount } = renderPage("/factories/f1");
    expect(screen.getByRole("region", { name: "Missing information" })).toHaveTextContent("Nobody yet - Add the person you deal with there, under People.");
    unmount();
    renderPage("/factories/f2");
    expect(screen.queryByRole("region", { name: "Missing information" })).not.toBeInTheDocument();
  });

  it("greys out Delete on a factory with orders, saying why", () => {
    renderPage("/factories/f1");
    const remove = screen.getByRole("button", { name: "Delete" });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAttribute("title", "Ocean Factory has 1 order, so it can't be deleted. Assign those orders elsewhere first.");
  });
});
