import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ConfirmProvider } from "../../components/Confirm";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import type { Athlete } from "../../data/queries";
import { AthletePhoto } from "./AthletePhoto";
import { AthleteThumb } from "./AthleteThumb";

const upload = vi.fn<(...args: unknown[]) => Promise<void>>(async () => {});
vi.mock("../../lib/pictures", async (original) => ({
  ...(await original<typeof import("../../lib/pictures")>()),
  pictureLink: async (id: string) => `https://r2.test/${id}`,
  uploadAthletePhoto: (...args: unknown[]) => upload(...args),
}));
let size = { width: 2000, height: 1500 };
vi.mock("../../lib/photoCrop", async (original) => ({
  ...(await original<typeof import("../../lib/photoCrop")>()),
  readPhoto: async () => ({ image: { close: () => {} }, ...size }),
  drawCrop: () => true,
  cutPhoto: async (_: unknown, crop: unknown) => ({ full: crop, small: crop }),
}));
const view = vi.hoisted(() => ({ as: false }));
vi.mock("../../lib/viewAs", async (original) => ({
  ...(await original<typeof import("../../lib/viewAs")>()),
  readViewAs: () => (view.as ? {} : null),
}));

const KAI = { id: "a1", first_name: "Kai", last_name: "Lenny" } as Athlete;
const show = (athlete: Athlete) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <ConfirmProvider>
          <NoticeBar />
          <AthletePhoto athlete={athlete} />
        </ConfirmProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );
const choose = () =>
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "a.jpg", { type: "image/jpeg" })] } });

beforeEach(() => {
  upload.mockReset();
  size = { width: 2000, height: 1500 };
  view.as = false;
});

describe("An athlete's photo", () => {
  it("shows the initials and Add photo when there's none", () => {
    show(KAI);
    expect(screen.getByText("KL")).toBeInTheDocument();
    expect(screen.getByText("Add photo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove photo" })).not.toBeInTheDocument();
  });

  it("shows the photo with Change and Remove, and opens it larger", async () => {
    show({ ...KAI, photo_id: "full1", small_photo_id: "small1" });
    await userEvent.click(await screen.findByRole("button", { name: "Open Kai Lenny's photo larger" }));
    expect(screen.getByRole("img", { name: "Kai Lenny's profile photo" })).toHaveAttribute("src", "https://r2.test/full1");
    expect(screen.getByText("Change photo")).toBeInTheDocument();
    expect(screen.getByText("Remove photo")).toBeInTheDocument();
  });

  it("can't be changed while viewing as someone", () => {
    view.as = true;
    show(KAI);
    expect(screen.queryByText("Add photo")).not.toBeInTheDocument();
  });

  it("changes nothing on Cancel", async () => {
    show(KAI);
    choose();
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Fit your photo")).not.toBeInTheDocument();
    expect(upload).not.toHaveBeenCalled();
  });

  it("saves what's in the frame, moved with the keyboard", async () => {
    show(KAI);
    choose();
    const stage = await screen.findByRole("application", { name: "Photo position" });
    fireEvent.keyDown(stage, { key: "+" });
    fireEvent.keyDown(stage, { key: "ArrowLeft" });
    await userEvent.click(screen.getByRole("button", { name: "Save photo" }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    const [{ full }, id] = upload.mock.calls[0] as [{ full: { zoom: number; x: number } }, string];
    expect(id).toBe("a1");
    expect(full.zoom).toBeCloseTo(1.1);
    // The photo went left, so the frame is right of the middle.
    expect(full.x).toBeGreaterThan(1000);
    expect(await screen.findByText("Photo saved.")).toBeInTheDocument();
    expect(screen.queryByText("Fit your photo")).not.toBeInTheDocument();
  });

  it("keeps the window open and the old photo when saving fails", async () => {
    upload.mockRejectedValue(new Error("No connection"));
    show({ ...KAI, photo_id: "full1" });
    choose();
    await userEvent.click(await screen.findByRole("button", { name: "Save photo" }));
    expect((await screen.findAllByText(/Couldn't save the photo: No connection/)).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Save photo" })).toBeEnabled();
    expect(document.querySelector(".photo-open img")).toHaveAttribute("src", "https://r2.test/full1");
  });

  it("warns when the part in the frame is under 1080 pixels", async () => {
    show(KAI);
    choose();
    const stage = await screen.findByRole("application", { name: "Photo position" });
    expect(screen.queryByText(/may look blurry/)).not.toBeInTheDocument();
    for (let i = 0; i < 5; i++) fireEvent.keyDown(stage, { key: "+" });
    expect(screen.getByText(/may look blurry/)).toBeInTheDocument();
  });
});

describe("The small photo in lists", () => {
  it("shows the small copy, linked for those who can open the athlete", async () => {
    const { container } = render(<MemoryRouter><AthleteThumb athlete={KAI} photoId="small1" to="/athletes/a1" /></MemoryRouter>);
    await waitFor(() => expect(container.querySelector("img")).toHaveAttribute("src", "https://r2.test/small1"));
    expect(container.querySelector("a")).toHaveAttribute("href", "/athletes/a1");
  });
  it("shows initials when there's none, and no link for other athletes", () => {
    const { container } = render(<AthleteThumb athlete={KAI} photoId={null} />);
    expect(container.textContent).toBe("KL");
    expect(container.querySelector("a")).toBeNull();
  });
});
