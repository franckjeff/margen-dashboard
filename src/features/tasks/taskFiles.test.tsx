import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NoticeBar, NoticeProvider } from "../../components/Notice";
import type { Task } from "../../data/queries";
import { TaskDescription } from "./taskFiles";

const signedIn = vi.hoisted(() => ({ userId: "me", role: "admin" }));
const uploaded = vi.hoisted(() => vi.fn());
const updated = vi.hoisted(() => vi.fn());
const ID = "0000ace5-0000-4000-8000-000000000001";

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../../lib/pictures", async (original) => ({
  ...(await original<typeof import("../../lib/pictures")>()),
  pictureLink: async () => "https://r2.example/signed",
  uploadFile: async (file: File, owner: object) => {
    uploaded(file.name, owner);
    return ID;
  },
}));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: (_: string, id: string) =>
          table === "tasks"
            ? Promise.resolve({ data: [{ description: "Changed since\nby Ana" }], error: null })
            : { not: () => ({ order: async () => ({ data: [{ id: "f1", name: `sizes of ${id}.pdf`, size_bytes: 2048 }], error: null }) }) },
      }),
      update: (row: object) => ({
        eq: () => ({
          select: async () => {
            updated(row);
            return { data: [{ id: "t1" }], error: null };
          },
        }),
      }),
    }),
  },
}));

const show = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <NoticeBar />
        <TaskDescription task={{ id: "t1", description: "Old text" } as Task} edit={null} section />
      </NoticeProvider>
    </QueryClientProvider>,
  );
  return screen.getByRole("heading", { name: "Description" }).closest("section")!;
};
const drop = (at: Element, ...files: File[]) => fireEvent.drop(at, { dataTransfer: { files, types: ["Files"] } });

beforeEach(() => {
  signedIn.role = "admin";
  uploaded.mockClear();
  updated.mockClear();
});

describe("files dropped on a task's description", () => {
  it("adds a picture to the end of the text as it is now", async () => {
    drop(show(), new File(["x"], "logo.png", { type: "image/png" }));
    await waitFor(() => expect(updated).toHaveBeenCalledWith({ description: `<p>Changed since</p><p>by Ana</p><img data-file="${ID}">` }));
    expect(uploaded).toHaveBeenCalledWith("logo.png", { task_id: "t1" });
  });

  it("keeps a document beside the text, which doesn't change", async () => {
    drop(show(), new File(["x"], "sizes.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("sizes.pdf is added.")).toBeInTheDocument();
    expect(uploaded).toHaveBeenCalledWith("sizes.pdf", { task_id: "t1" });
    expect(updated).not.toHaveBeenCalled();
  });

  it("says when a file can't be added", async () => {
    drop(show(), new File(["x"], "design.ai", { type: "" }));
    expect(await screen.findByText(/design\.ai isn't added/)).toBeInTheDocument();
    expect(uploaded).not.toHaveBeenCalled();
  });

  it("shows the files to others, without adding or removing", async () => {
    signedIn.role = "designer";
    const section = show();
    expect(await screen.findByRole("link", { name: /sizes of t1\.pdf/ })).toBeInTheDocument();
    expect(screen.queryByText("Add files")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    drop(section, new File(["x"], "sizes.pdf", { type: "application/pdf" }));
    expect(uploaded).not.toHaveBeenCalled();
  });
});
