import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { NotesSection } from "./NotesSection";

const NOTE = { id: "n1", task_id: "t1", body: "3 shirts, 2 hats", created_at: "2026-12-16T02:09:41Z", created_by: "franck", author_name: "Franck Tetard", mentions: [] };

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => ({ userId: "alex", role: "marketing", firstName: "Alex" }) }));
vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useNotesAbout: () => ({ data: [NOTE], isPending: false, isError: false }),
  useMentionable: () => ({ data: [{ id: "franck", name: "Franck Tetard", role: "admin" }], isPending: false, isError: false }),
}));

const renderBox = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter initialEntries={[path]}>
          <NotesSection subject={{ task_id: "t1" }} />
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

  it("starts empty otherwise", () => {
    renderBox("/tasks/t1");
    expect(screen.getByRole("textbox", { name: "New note" })).toHaveValue("");
  });
});
