import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { NotesSection } from "./NotesSection";
import { NoteBody } from "./mentions";

const saved: { name: string; args: unknown }[] = [];
let refuse = false;
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: { rpc: async (name: string, args: unknown) => (saved.push({ name, args }), refuse ? { data: null, error: { message: "No" } } : { data: "n2", error: null }) },
}));
vi.mock("../../lib/taskPictures", () => ({ storeTaskPicture: async (f: File, task: string) => `${task}-${f.name}` }));
vi.mock("../../lib/pictures", async (original) => ({
  ...(await original<typeof import("../../lib/pictures")>()),
  pictureLink: async (id: string) => `https://pictures.test/${id}`,
}));
const png = (name: string) => new File(["x"], name, { type: "image/png" });
const paste = (files: File[], text = "") => fireEvent.paste(screen.getByRole("textbox", { name: "New note" }), { clipboardData: { files, getData: () => text } });

const NOTE = { id: "n1", task_id: "t1", body: "3 shirts, 2 hats", created_at: "2026-12-16T02:09:41Z", created_by: "franck", author_name: "Franck Tetard", mentions: [] };

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "alex", role: "marketing", firstName: "Alex" }) }));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useNotesAbout: () => ({ data: [NOTE], isPending: false, isError: false }),
  useMentionable: () => ({ data: [{ id: "franck", name: "Franck Tetard", role: "admin" }], isPending: false, isError: false }),
}));

const renderBox = (path: string, subject: { task_id: string } | { project_id: string } = { task_id: "t1" }) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter initialEntries={[path]}>
          <NotesSection subject={subject} />
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

describe("Notes box", () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = () => {};
  });

  it("opens ready to reply, tagging the note's author, from the Dashboard's Reply", async () => {
    renderBox("/tasks/t1?reply=n1");
    const box = screen.getByRole("textbox", { name: "New note" });
    await waitFor(() => expect(box).toHaveValue("@Franck Tetard "));
    expect(box).toHaveFocus();
  });

  describe("pictures on a task's notes", () => {
    beforeAll(() => {
      URL.createObjectURL = () => "blob:x";
      URL.revokeObjectURL = () => {};
    });
    beforeEach(() => {
      saved.length = 0;
      refuse = false;
    });

    it("saves pasted pictures with the note, then empties the box", async () => {
      renderBox("/tasks/t1");
      const box = screen.getByRole("textbox", { name: "New note" });
      fireEvent.change(box, { target: { value: "Like this" } });
      paste([png("one.png"), png("two.png")]);
      expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(2);
      fireEvent.click(screen.getByRole("button", { name: "Save note" }));
      await waitFor(() => expect(saved).toEqual([{ name: "add_task_note", args: { p_task: "t1", p_body: "Like this", p_pictures: ["t1-one.png", "t1-two.png"] } }]));
      await waitFor(() => expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument());
      expect(box).toHaveValue("");
    });

    it("saves a picture without words", async () => {
      renderBox("/tasks/t1");
      paste([png("one.png")]);
      fireEvent.keyDown(screen.getByRole("textbox", { name: "New note" }), { key: "Enter" });
      await waitFor(() => expect(saved[0]?.args).toMatchObject({ p_body: "", p_pictures: ["t1-one.png"] }));
    });

    it("keeps the words and pictures when saving fails", async () => {
      refuse = true;
      renderBox("/tasks/t1");
      const box = screen.getByRole("textbox", { name: "New note" });
      fireEvent.change(box, { target: { value: "Like this" } });
      paste([png("one.png")]);
      fireEvent.click(screen.getByRole("button", { name: "Save note" }));
      await waitFor(() => expect(saved).toHaveLength(1));
      await waitFor(() => expect(box).toBeEnabled());
      expect(box).toHaveValue("Like this");
      expect(screen.getByRole("button", { name: "Remove one.png" })).toBeInTheDocument();
    });

    it("pastes the words, not a picture of them, from Word or Excel", () => {
      renderBox("/tasks/t1");
      paste([png("one.png")], "Some words");
      expect(screen.queryByRole("button", { name: /^Remove / })).not.toBeInTheDocument();
    });

    it("isn't offered on other notes", () => {
      renderBox("/projects/p1", { project_id: "p1" });
      expect(screen.queryByText("Add pictures")).not.toBeInTheDocument();
    });

    it("shows a note's pictures in the order they were added", async () => {
      render(<NoteBody note={{ body: "Look", pictures: [{ id: "b", name: "second", sort_order: 2 }, { id: "a", name: "first", sort_order: 1 }] }} />);
      await waitFor(() => expect(screen.getAllByRole("img").map((i) => i.getAttribute("alt"))).toEqual(["first", "second"]));
    });
  });

  it("starts empty otherwise", () => {
    renderBox("/tasks/t1");
    expect(screen.getByRole("textbox", { name: "New note" })).toHaveValue("");
  });
});
