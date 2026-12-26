import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { OrderEntryPage } from "./OrderEntryPage";

const signedIn = vi.hoisted(() => ({ userId: "me", role: "admin", email: "me@example.com", firstName: "Me" }));
const rpc = vi.hoisted(() => vi.fn());

const ITEM = {
  id: "cap",
  name: "Cap",
  item_name: "Cap",
  catalog_item_id: "cap",
  gender: "unisex",
  image_id: null,
  item_code: "CAP",
  item_position: 1,
  price_group_id: "g-hats",
  style_name: "Hats",
  style_position: 1,
  style_sizes: ["One Size"],
};

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    rpc: async (name: string, args: object) => {
      rpc(name, args);
      if (name === "order_entry_items") return { data: [ITEM], error: null };
      if (name === "create_order") return { data: "new-order", error: null };
      return { data: null, error: null };
    },
  },
}));
vi.mock("../organizations/ShipsTo", () => ({
  useMyOrganizations: () => ({ data: [{ id: "org-1", name: "Lanakila", currency: "USD" }], isPending: false }),
}));
vi.mock("../organizations/OrganizationsPage", () => ({ NewOrganizationForm: () => <p>New organization form</p> }));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  usePrices: () => ({
    data: { styles: [{ id: "s-hats", name: "Hats" }], groups: [{ id: "g-hats", style_id: "s-hats" }], addons: [{ id: "patch", style_id: "s-hats", label: "Rubber patch", charge: "piece", unit_price: null, unit_price_hkd: null }], prices: [] },
    isPending: false,
    isError: false,
  }),
  useOrganizations: () => ({ data: [{ id: "org-1", name: "Lanakila", state: null, country: null }], isPending: false }),
  useEvents: () => ({
    data: [{ id: "ev-1", name: "Molokai Hoe", event_date: "2099-10-11", state: "Hawaii", country: "United States", attending: 0 }],
    isPending: false,
  }),
}));
vi.mock("../prices/QuoteSummary", () => ({ QuoteSummary: () => null }));

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NoticeProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/order" element={<OrderEntryPage />} />
            <Route path="/customs/:id" element={<p>Order page</p>} />
          </Routes>
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("The order form", () => {
  beforeEach(() => rpc.mockClear());

  it("lets an admin create the order with its items in one step, then opens it", async () => {
    signedIn.role = "admin";
    const user = userEvent.setup();
    renderAt("/order?organization=org-1");
    expect(await screen.findByRole("heading", { name: "New order" })).toBeInTheDocument();
    // An admin doesn't give a club's contact details.
    expect(screen.queryByLabelText(/Your name/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/Margen order ID/), "2027_1_LANAKILA");
    await user.selectOptions(screen.getByLabelText("Style"), "Hats");
    await user.selectOptions(screen.getByLabelText("Item"), "cap");
    await user.type(screen.getByLabelText("Quantity"), "12");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    // The race is an event, found by typing.
    await user.type(screen.getByRole("combobox", { name: /Race/ }), "molokai");
    await user.click(await screen.findByRole("option", { name: /Molokai Hoe/ }));
    await user.type(screen.getByLabelText(/Notes/), "Logo on the side");
    await user.click(screen.getByRole("button", { name: "Create order" }));
    expect(await screen.findByText("Order page")).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith(
      "create_order",
      expect.objectContaining({
        margen_order_id: "2027_1_LANAKILA",
        organization_id: "org-1",
        lines: [{ item_id: "cap", size: "One Size", custom_name: null, quantity: 12 }],
        event_id: "ev-1",
        note: "Logo on the side",
      }),
    );
  });

  it("shows a style's add-ons once it's chosen, and sends them only with an item of that style", async () => {
    signedIn.role = "admin";
    const user = userEvent.setup();
    renderAt("/order");
    await user.type(await screen.findByLabelText(/Margen order ID/), "2027_3_LANAKILA");
    expect(screen.queryByText(/add-ons for/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Item")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Style"), "Hats");
    await user.click(screen.getByLabelText("Rubber patch"));
    await user.click(screen.getByRole("button", { name: "Create order without items" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("create_order", expect.objectContaining({ addon_ids: [] })));
  });

  it("keeps an add-on ticked before its item was added", async () => {
    signedIn.role = "admin";
    const user = userEvent.setup();
    renderAt("/order");
    await user.type(await screen.findByLabelText(/Margen order ID/), "2027_4_LANAKILA");
    await user.selectOptions(screen.getByLabelText("Style"), "Hats");
    await user.click(screen.getByLabelText("Rubber patch"));
    await user.selectOptions(screen.getByLabelText("Item"), "cap");
    await user.type(screen.getByLabelText("Quantity"), "3{Enter}");
    await user.click(screen.getByRole("button", { name: "Create order" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("create_order", expect.objectContaining({ addon_ids: ["patch"] })));
  });

  it("lets an admin create an order without items yet", async () => {
    signedIn.role = "admin";
    const user = userEvent.setup();
    renderAt("/order");
    await user.type(await screen.findByLabelText(/Margen order ID/), "2027_2_LANAKILA");
    await user.click(screen.getByRole("button", { name: "Create order without items" }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("create_order", expect.objectContaining({ margen_order_id: "2027_2_LANAKILA", lines: [] })));
  });

  it("still sends a club's order as a request", async () => {
    signedIn.role = "club";
    renderAt("/order");
    expect(await screen.findByRole("heading", { name: "Submit an order" })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Margen order ID/)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Your name/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send order" })).toBeInTheDocument();
  });
});

describe("Adding a missing race on the order form", () => {
  it("offers to add a new event", async () => {
    signedIn.role = "club";
    const user = userEvent.setup();
    renderAt("/order");
    await user.click(await screen.findByRole("button", { name: "Add a new event" }));
    expect(await screen.findByRole("dialog", { name: "Add event" })).toBeInTheDocument();
    expect(screen.getByText(/MARGEN checks every new event/)).toBeInTheDocument();
  });
});
