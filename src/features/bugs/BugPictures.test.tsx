import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MAX_PICTURES, PicturePicker } from "../../components/PicturePicker";
import { storeBugPictures } from "./BugPictures";

const upload = vi.hoisted(() => vi.fn());
vi.mock("../../lib/pictures", async (original) => ({
  ...(await original<typeof import("../../lib/pictures")>()),
  uploadFile: upload,
}));

beforeAll(() => {
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};
});
beforeEach(() => upload.mockReset());

const png = (name: string) => new File(["x"], name, { type: "image/png" });
const file = (name: string, type = "") => new File(["x"], name, { type });

function Picker() {
  const [files, setFiles] = useState<File[]>([]);
  return <PicturePicker files={files} onChange={setFiles} />;
}

describe("Bug report screenshots", () => {
  it("are chosen with previews, can be taken off, and stop at the most allowed", async () => {
    const user = userEvent.setup();
    render(<Picker />);
    const input = screen.getByLabelText(/Screenshots/);
    await user.upload(input, [png("one.png"), png("two.png")]);
    expect(screen.getByRole("img", { name: "one.png" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove one.png" }));
    expect(screen.queryByRole("img", { name: "one.png" })).not.toBeInTheDocument();
    await user.upload(screen.getByLabelText(/Screenshots/), Array.from({ length: 6 }, (_, i) => png(`s${i}.png`)));
    expect(screen.getAllByRole("img")).toHaveLength(MAX_PICTURES);
    expect(screen.queryByLabelText(/Screenshots/)).not.toBeInTheDocument();
  });

  it("are stored on the report, counting any that fail", async () => {
    upload.mockResolvedValueOnce("id1").mockRejectedValueOnce(new Error("too large"));
    expect(await storeBugPictures("bug1", [png("a.png"), png("b.png")])).toBe(1);
    expect(upload).toHaveBeenCalledWith(expect.any(File), { bug_report_id: "bug1" });
  });

  it("take documents too, shown by name, and say which files they don't take", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<Picker />);
    await user.upload(screen.getByLabelText(/Screenshots and files/), [
      file("Order sizes.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
      file("notes.csv"),
      file("tool.exe", "application/x-msdownload"),
    ]);
    expect(screen.getByText("Order sizes.xlsx")).toBeInTheDocument();
    expect(screen.getByText("notes.csv")).toBeInTheDocument();
    expect(screen.queryByText("tool.exe")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("tool.exe isn't added");
  });
});
