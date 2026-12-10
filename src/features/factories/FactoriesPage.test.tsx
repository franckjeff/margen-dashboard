import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { FactoriesPage } from "./FactoriesPage";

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

  it("closes the window with ×, back to the list", async () => {
    const user = userEvent.setup();
    renderPage("/factories/new");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/factories");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("marks the ones without a contact with a warning sign", () => {
    renderPage("/factories");
    expect(screen.getByTestId("factory-warning-f1")).toHaveAttribute("title", "No contacts - Link one under Contacts.");
    expect(screen.getByTestId("factory-warning-f1")).toHaveClass("needed");
    expect(screen.queryByTestId("factory-warning-f2")).not.toBeInTheDocument();
  });

  it("says on its page what's missing, and nothing when it has it all", () => {
    const { unmount } = renderPage("/factories/f1");
    expect(screen.getByRole("region", { name: "Missing information" })).toHaveTextContent("No contacts - Link one under Contacts.");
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
