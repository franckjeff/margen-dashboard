import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NoticeProvider } from "../../components/Notice";
import type { Order } from "../../data/queries";
import { UploadItems } from "./UploadItems";

// What the OneDrive function says about the order's folder, set per test.
let listing: Record<string, unknown> = { set_up: true, path: "USA/LANAKILA", parts: [] };
vi.mock("./orderFileUpload", async (original) => ({
  ...(await original<typeof import("./orderFileUpload")>()),
  call: async (body: { action: string }) => (body.action === "list" ? listing : { folders: [] }),
}));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useItems: () => ({ data: [], isPending: false }),
  useOrderLines: () => ({ data: [] }),
  usePrices: () => ({ data: { styles: [], addons: [] }, isPending: false }),
}));
const readSheets = vi.fn(async () => []);
vi.mock("../../lib/spreadsheet", async (original) => ({
  ...(await original<typeof import("../../lib/spreadsheet")>()),
  readSheets: (...args: unknown[]) => readSheets(...(args as [])),
}));
vi.mock("../orderEntry/orderTemplate", async (original) => ({
  ...(await original<typeof import("../orderEntry/orderTemplate")>()),
  linesFromWorkbook: () => ({ lines: [], errors: [] }),
}));

const ORDER = { id: "o1", margen_order_id: "2026_1_WEST_DRAGON", organization_id: null, organization_name: "WEST DRAGON", organization: { id: "g1", name: "WEST DRAGON" } } as unknown as Order;

const renderWindow = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <UploadItems order={ORDER} onClose={() => undefined} />
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("Upload items", () => {
  it("reads a spreadsheet dropped on the box", async () => {
    listing = { set_up: true, path: "USA/LANAKILA", parts: [] };
    renderWindow();
    expect(await screen.findByText("Drop the spreadsheet here, or")).toBeInTheDocument();
    const file = new File(["x"], "west-dragon.xlsx");
    fireEvent.drop(screen.getByText("Drop the spreadsheet here, or").parentElement!, { dataTransfer: { files: [file], types: ["Files"] } });
    await waitFor(() => expect(readSheets).toHaveBeenCalledWith(file));
    expect(await screen.findByText("west-dragon.xlsx")).toBeInTheDocument();
  });

  it("sets up the order's folder right there when it has none, starting from a client folder found in OneDrive", async () => {
    listing = { set_up: false, path: null, suggested_path: "HONG KONG/WEST DRAGON", parts: [] };
    renderWindow();
    expect(await screen.findByRole("combobox", { name: "Client or event folder" })).toHaveValue("HONG KONG/WEST DRAGON");
    expect(screen.getByText(/Found in OneDrive: a folder named after WEST DRAGON/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create the folders" })).toBeInTheDocument();
    expect(screen.queryByText("Drop the spreadsheet here, or")).not.toBeInTheDocument();
  });

  it("offers close names, and never starts from or accepts just a country", async () => {
    listing = { set_up: false, path: "USA", suggested_path: null, close_paths: ["USA/WEST DRAGONS"], parts: [] };
    renderWindow();
    const box = await screen.findByRole("combobox", { name: "Client or event folder" });
    expect(box).toHaveValue("");
    fireEvent.change(box, { target: { value: "USA" } });
    expect(screen.getByText("Add the client's folder after USA, e.g. USA/LANAKILA.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "USA/WEST DRAGONS" }));
    expect(box).toHaveValue("USA/WEST DRAGONS");
    expect(screen.getByText(/Folder: CLIENTS \/ USA \/ WEST DRAGONS/)).toBeInTheDocument();
  });
});
