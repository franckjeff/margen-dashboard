import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeProvider } from "../../components/Notice";
import type { Order } from "../../data/queries";
import { OrderLines } from "./OrderLines";

const item = (id: string, gender: string, catalog: string, name: string, style: string) => ({
  id,
  gender,
  name,
  catalog_item_id: catalog,
  catalog: { name, style_id: style, image_id: null },
});
const addons = [
  { id: "hivis", style_id: "racer", style: "Racer Jerseys", label: "Hi-Vis", charge: "piece" },
  { id: "logo", style_id: "hats", style: "Hats", label: "Side logo", charge: "piece" },
  { id: "names", style_id: "racer", style: "Racer Jerseys", label: "Name print", charge: "named" },
];
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useItems: () => ({
    data: [item("ss-m", "men", "ss", "Short Sleeve", "racer"), item("ss-w", "women", "ss", "Short Sleeve", "racer"), item("cap", "unisex", "cap", "Cap", "hats"), item("bean", "unisex", "bean", "Beanie", "beanies"), item("rb-w", "women", "rb", "Racerback", "racer")],
    isPending: false,
  }),
  useOrderLines: () => ({ data: [], isPending: false }),
  useAddonNames: () => ({ data: addons, isPending: false }),
  usePrices: () => ({
    data: {
      styles: [
        { id: "racer", name: "Racer Jerseys", position: 1, sizes: ["S", "M"] },
        { id: "hats", name: "Hats", position: 2, sizes: ["One Size"] },
        { id: "beanies", name: "Beanies", position: 3, sizes: ["One Size"] },
      ],
      addons,
    },
    isPending: false,
  }),
}));

const edit = (addon_ids: string[] = []) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <ConfirmProvider>
          <MemoryRouter>
            <OrderLines order={{ id: "o1", addon_ids, archived_at: null } as unknown as Order} />
          </MemoryRouter>
        </ConfirmProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
};
const choose = (list: string, value: string) => fireEvent.change(screen.getByRole("combobox", { name: list }), { target: { value } });

describe("adding an order's items", () => {
  it("starts with the style alone, with no add-ons", () => {
    edit();
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
    expect(screen.queryByText(/add-ons/i)).not.toBeInTheDocument();
  });

  it("shows the style's add-ons, then its item, then the rest", () => {
    edit();
    choose("Style", "Racer Jerseys");
    expect(screen.getByLabelText("Hi-Vis")).toBeInTheDocument();
    expect(screen.queryByLabelText("Side logo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Quantity")).not.toBeInTheDocument();
    choose("Item", "ss");
    choose("Gender", "ss-w");
    for (const label of ["Size", "Quantity", /Custom name/]) expect(screen.getByLabelText(label)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add item" })).toBeInTheDocument();
  });

  it("asks for no gender, size or name when there's nothing to choose", () => {
    edit();
    choose("Style", "Hats");
    choose("Item", "cap");
    expect(screen.queryByRole("combobox", { name: "Gender" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Custom name/)).not.toBeInTheDocument();
    expect(screen.getByText("One Size")).toBeInTheDocument();
    expect(document.querySelector<HTMLInputElement>('input[name="item_id"]')).toHaveValue("cap");
  });

  it("says which gender an item comes in when there's only one", () => {
    edit();
    choose("Style", "Racer Jerseys");
    choose("Item", "rb");
    expect(screen.getByText("Women")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Gender" })).not.toBeInTheDocument();
  });

  it("says nothing about add-ons for a style without any", () => {
    edit();
    choose("Style", "Beanies");
    expect(screen.queryByText(/add-ons/i)).not.toBeInTheDocument();
  });

  it("still shows an add-on that's ticked when no item of its style is left", () => {
    edit(["logo"]);
    expect(screen.getByLabelText("Side logo")).toBeChecked();
  });
});
