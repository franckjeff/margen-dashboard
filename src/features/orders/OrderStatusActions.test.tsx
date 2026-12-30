import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import type { Order } from "../../data/queries";
import { OrderStatusActions } from "./OrderStatusActions";

const update = vi.fn();
const approve = vi.fn();
const files = vi.hoisted(() => ({ document_name: "job_sheet", document: [] as object[], artwork: [] as object[], inOneDrive: [] as object[] }));
const addFile = vi.hoisted(() => vi.fn());
vi.mock("./orderFileUpload", async (original) => ({ ...(await original<typeof import("./orderFileUpload")>()), addOrderFile: addFile }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    // Reading the order's folder, which records the files put straight in OneDrive.
    functions: {
      invoke: async () => {
        const recorded = files.inOneDrive.length > 0;
        files.document.push(...files.inOneDrive.splice(0));
        return { data: { set_up: true, path: null, parts: [], recorded }, error: null };
      },
    },
    from: () => ({
      update: (changes: unknown) => {
        update(changes);
        return { eq: () => ({ select: async () => ({ data: [{ id: "o1" }], error: null }) }) };
      },
    }),
    rpc: async (name: string, args: unknown) => {
      if (name === "order_approvals_state")
        return { data: { document_name: files.document_name, document: { files: files.document, approved: null }, artwork: { files: files.artwork, approved: null } }, error: null };
      approve(name, args);
      return { data: null, error: null };
    },
  },
}));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useFactories: () => ({ data: [{ id: "f1", name: "Factory One" }] }),
}));

// Everything a factory needs.
const complete = {
  organization_id: "org",
  pieces: 2,
  has_contact_email: true,
  delivery_name: "Kai Lee",
  delivery_phone: "+1 808 555 0100",
  delivery_address_line1: "1 Beach Road",
  delivery_city: "Honolulu",
  delivery_country: "United States",
};
const show = (o: Partial<Order>, admin = true) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <NoticeBar />
        <ConfirmProvider>
          <OrderStatusActions order={{ id: "o1", margen_order_id: "2026_1_TEST", factory_id: "f1", archived_at: null, ...complete, ...o } as Order} admin={admin} />
        </ConfirmProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
// The button at the foot of the window, named like the one that opened it.
const confirm = (name: string) => fireEvent.click(screen.getAllByRole("button", { name }).at(-1)!);
const changed = (changes: object) => waitFor(() => expect(update.mock.calls).toEqual([[changes]]));

describe("an order's status controls", () => {
  beforeEach(() => {
    update.mockClear();
    approve.mockClear();
    addFile.mockClear();
    Object.assign(files, { document_name: "job_sheet", document: [], artwork: [], inOneDrive: [] });
  });

  it("sends a complete New order to the factory picked", async () => {
    show({ order_status: "new", factory_id: null });
    press("Send to factory");
    fireEvent.change(screen.getByLabelText(/^Factory/), { target: { value: "f1" } });
    confirm("Send to factory");
    await changed({ factory_id: "f1" });
  });

  it("doesn't send an incomplete one", () => {
    show({ order_status: "new", factory_id: null, pieces: 0 });
    press("Send to factory");
    expect(screen.queryByLabelText(/^Factory/)).not.toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
  });

  const file = (item_id: string) => ({ item_id, name: `${item_id}.pdf`, added_at: "2027-01-05T00:00:00Z" });
  const sheet = new File(["x"], "RKU.pdf");

  it("has the factory add its job sheet with its own order ID and shipping date", async () => {
    show({ order_status: "sent_to_factory", factory_order_id: null, estimated_ship_date: null }, false);
    fireEvent.click(await screen.findByRole("button", { name: "Add job sheet" }));
    const input = await screen.findByLabelText(/Job sheet file/);
    fireEvent.change(input, { target: { files: [sheet] } });
    expect(screen.getByText("RKU.pdf")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Factory order ID/), { target: { value: "RKU-1" } });
    fireEvent.change(screen.getByLabelText(/Estimated shipping date/), { target: { value: "2027-01-15" } });
    fireEvent.submit(input.closest("form")!);
    await changed({ factory_order_id: "RKU-1", estimated_ship_date: "2027-01-15" });
    await waitFor(() => expect(addFile).toHaveBeenCalledWith("o1", "document", sheet, expect.any(Function)));
  });

  // The box in the open window, and files dropped on it.
  const box = async () => (await screen.findByLabelText(/files?$/)).closest(".drop-zone")!;
  const drop = (zone: Element, dropped: File[]) => fireEvent.drop(zone, { dataTransfer: { files: dropped, types: ["Files"] } });

  it("takes a job sheet dropped on the window, one at a time", async () => {
    show({ order_status: "sent_to_factory" });
    fireEvent.click(await screen.findByRole("button", { name: "Add job sheet" }));
    const zone = await box();
    drop(zone, [sheet, new File(["y"], "other.pdf")]);
    expect((await screen.findAllByText(/Only one job sheet at a time/)).length).toBeGreaterThan(0);
    fireEvent.submit(zone.closest("form")!);
    expect((await screen.findAllByText("Choose the job sheet file.")).length).toBeGreaterThan(0);
    expect(addFile).not.toHaveBeenCalled();
    drop(zone, [new File(["y"], "other.pdf")]);
    drop(zone, [sheet]);
    expect(screen.queryByText("other.pdf")).not.toBeInTheDocument();
    fireEvent.submit(zone.closest("form")!);
    await waitFor(() => expect(addFile.mock.calls.map((c) => c.slice(0, 3))).toEqual([["o1", "document", sheet]]));
  });

  it("adds up artwork dropped in several goes, without repeats, and lets one be removed", async () => {
    show({ order_status: "factory_accepted" }, false);
    fireEvent.click(await screen.findByRole("button", { name: "Add artwork" }));
    const zone = await box();
    const back = new File(["y"], "back.pdf");
    drop(zone, [sheet]);
    drop(zone, [sheet, back, new File(["z"], "wrong.pdf")]);
    expect(screen.getByText("3 files chosen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove wrong.pdf" }));
    fireEvent.submit(zone.closest("form")!);
    await waitFor(() => expect(addFile.mock.calls.map((c) => c[2])).toEqual([sheet, back]));
  });

  it("calls it a PI for the factories that send one", async () => {
    files.document_name = "pi";
    show({ order_status: "sent_to_factory" }, false);
    expect(await screen.findByRole("button", { name: "Add PI" })).toBeInTheDocument();
  });

  it("tells the factory to wait once its file is there", async () => {
    files.document = [file("sheet")];
    show({ order_status: "sent_to_factory" }, false);
    expect(await screen.findByText("Waiting for MARGEN to approve your job sheet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /job sheet/ })).not.toBeInTheDocument();
  });

  it("can't approve without the file, only add it", async () => {
    files.document = [file("sheet")];
    show({ order_status: "factory_accepted" });
    fireEvent.click(await screen.findByRole("button", { name: "Add artwork" }));
    expect(await screen.findByLabelText(/Artwork files/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve/ })).not.toBeInTheDocument();
  });

  it("approves a file put straight in OneDrive, without adding it again", async () => {
    files.inOneDrive = [{ item_id: "F9", name: "sheet.pdf", added_at: "2026-12-30T10:00:00Z" }];
    show({ order_status: "sent_to_factory" });
    fireEvent.click(await screen.findByRole("button", { name: "Add job sheet" }));
    expect(await screen.findByText(/sheet\.pdf/)).toBeInTheDocument();
    confirm("Approve job sheet");
    await waitFor(() => expect(approve).toHaveBeenCalledWith("approve_order_files", { order_id: "o1", step: "document", item_ids: ["F9"] }));
  });

  it("approves the version MARGEN chooses", async () => {
    files.document = [file("v2"), file("v1")];
    show({ order_status: "sent_to_factory" });
    fireEvent.click(await screen.findByRole("button", { name: "Approve job sheet" }));
    expect(await screen.findByLabelText(/^v2\.pdf/)).not.toBeChecked();
    fireEvent.click(screen.getByLabelText(/^v1\.pdf/));
    confirm("Approve job sheet");
    await waitFor(() => expect(approve).toHaveBeenCalledWith("approve_order_files", { order_id: "o1", step: "document", item_ids: ["v1"] }));
    await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).not.toBeInTheDocument());
  });

  it("approves the artwork files ticked together, none being ticked to start with", async () => {
    files.artwork = [file("front"), file("back"), file("old")];
    show({ order_status: "factory_accepted" });
    fireEvent.click(await screen.findByRole("button", { name: "Approve artwork" }));
    for (const name of [/^front/, /^back/, /^old/]) expect(await screen.findByLabelText(name)).not.toBeChecked();
    confirm("Approve artwork");
    expect(await screen.findAllByText(/Tick the files you're approving/)).not.toHaveLength(0);
    expect(approve).not.toHaveBeenCalled();
    for (const name of [/^front/, /^back/]) fireEvent.click(screen.getByLabelText(name));
    confirm("Approve artwork");
    await waitFor(() => expect(approve).toHaveBeenCalledWith("approve_order_files", { order_id: "o1", step: "artwork", item_ids: ["front", "back"] }));
  });

  it("adds several artwork files, and names the one that failed", async () => {
    addFile.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Dropped."));
    show({ order_status: "factory_accepted" }, false);
    fireEvent.click(await screen.findByRole("button", { name: "Add artwork" }));
    const input = await screen.findByLabelText(/Artwork files/);
    fireEvent.change(input, { target: { files: [sheet, new File(["y"], "back.pdf")] } });
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByText(/Couldn't add back\.pdf: Dropped\./)).toBeInTheDocument();
    expect(addFile).toHaveBeenCalledTimes(2);
  });

  it("starts production straight away, and steps back with the menu", async () => {
    const { unmount } = show({ order_status: "artwork_approved" }, false);
    press("Start production");
    await changed({ order_status: "in_production" });
    unmount();
    update.mockClear();
    show({ order_status: "in_production" }, false);
    fireEvent.change(screen.getByRole("combobox", { name: "Order status" }), { target: { value: "artwork_approved" } });
    await changed({ order_status: "artwork_approved" });
  });

  it("asks for the shipping details before shipping", async () => {
    show({ order_status: "in_production", actual_ship_date: "2027-01-20" }, false);
    press("Mark shipped");
    fireEvent.change(screen.getByLabelText(/Shipping method/), { target: { value: "DHL" } });
    fireEvent.change(screen.getByLabelText(/Tracker/), { target: { value: "1Z9" } });
    confirm("Mark shipped");
    await changed({ order_status: "shipped", actual_ship_date: "2027-01-20", shipping_method: "DHL", tracking_number: "1Z9" });
  });
});
