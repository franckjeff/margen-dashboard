import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import type { Item } from "../../data/queries";
import { ItemImageSection, ItemThumb } from "./ItemImage";

const upload = vi.fn(async () => "new-image");
vi.mock("../../lib/pictures", async (original) => ({
  ...(await original<typeof import("../../lib/pictures")>()),
  pictureLink: async (id: string) => `https://r2.test/${id}`,
  uploadItemImage: (...args: unknown[]) => upload(...(args as [])),
}));

const ITEM: Item = {
  id: "i1",
  item_code: "SH-01",
  name: "Short sleeve jersey",
  created_at: "2026-12-01T00:00:00Z",
  price_group_id: null,
  price_group: null,
  order_count: 0,
  pieces: 0,
  image_id: null,
} as Item;

const renderSection = (item: Item) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <NoticeBar />
        <ItemImageSection item={item} />
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("Item front image", () => {
  it("offers Add image when the item has none", () => {
    renderSection(ITEM);
    expect(screen.getByText("Add image")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(screen.getByText(/No image yet/)).toBeInTheDocument();
  });

  it("shows the image, with Replace and Remove", async () => {
    renderSection({ ...ITEM, image_id: "img1" });
    expect(await screen.findByRole("img", { name: "Front of Short sleeve jersey" })).toHaveAttribute("src", "https://r2.test/img1");
    expect(screen.getByText("Replace")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });

  it("stores a chosen file for the item", async () => {
    const { container } = renderSection(ITEM);
    const file = new File(["x"], "front.png", { type: "image/png" });
    fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [file] } });
    await waitFor(() => expect(upload).toHaveBeenCalledWith(file, "i1"));
  });

  it("refuses files that aren't JPEG, PNG or WebP", async () => {
    upload.mockClear();
    const { container } = renderSection(ITEM);
    fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] } });
    expect(await screen.findByText(/Only JPEG, PNG and WebP/)).toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });
});

describe("Item thumbnail", () => {
  it("keeps the row lined up when there's no image", () => {
    const { container } = render(<ItemThumb imageId={null} name="Jersey" />);
    expect(container.querySelector(".item-thumb.empty")).toBeInTheDocument();
  });

  it("shows the image when there is one", async () => {
    const { container } = render(<ItemThumb imageId="img2" name="Jersey" />);
    await waitFor(() => expect(container.querySelector("img.item-thumb")).toHaveAttribute("src", "https://r2.test/img2"));
  });
});
