import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { resetUiState } from "../../lib/uiState";
import { LabelPage } from "./LabelPage";

vi.mock("../../auth/AuthProvider", () => ({
  useSignedIn: () => ({ userId: "me", role: "admin" }),
}));

const ok = <T,>(data: T) => ({
  data,
  isPending: false,
  isError: false,
  error: null,
});
const labels = [
  { id: "shoot", name: "Shoot", color: "blue" },
  { id: "other", name: "Other", color: "red" },
];
const project = (
  id: string,
  name: string,
  status: string,
  labelIds: string[],
) => ({
  id,
  name,
  status,
  due_date: null,
  owner_id: "me",
  owner_name: "Me",
  delegates: [],
  labels: labelIds.map((label_id) => ({ label_id })),
});
const task = (
  id: string,
  title: string,
  status: string,
  labelIds: string[],
) => ({
  id,
  title,
  status,
  due_date: null,
  assignee_id: "sam",
  assignee: { first_name: "Sam", last_name: "Lee", email: "sam@example.com" },
  assignee_name: "Sam Lee",
  project: null,
  labels: labelIds.map((label_id) => ({ label_id })),
});

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useLabels: () => ok(labels),
  useProjects: () =>
    ok([
      project("p1", "Spring shoot", "active", ["shoot"]),
      project("p2", "Old shoot", "done", ["shoot"]),
      project("p3", "Unrelated", "active", ["other"]),
    ]),
  useTasks: () =>
    ok([
      task("t1", "Book photographer", "todo", ["shoot", "other"]),
      task("t2", "Pick location", "done", ["shoot"]),
      task("t3", "Order jerseys", "todo", []),
    ]),
}));

const show = (id = "shoot") =>
  render(
    <MemoryRouter initialEntries={[`/label/${id}`]}>
      <Routes>
        <Route path="/label/:id" element={<LabelPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe("LabelPage", () => {
  beforeEach(() => resetUiState());

  it("lists the open projects and tasks with the label, and each label opens its own page", () => {
    show();
    expect(
      screen.getByRole("link", { name: "Spring shoot" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Book photographer" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Old shoot")).not.toBeInTheDocument();
    expect(screen.queryByText("Pick location")).not.toBeInTheDocument();
    expect(screen.queryByText("Unrelated")).not.toBeInTheDocument();
    expect(screen.queryByText("Order jerseys")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Other" })[0]).toHaveAttribute(
      "href",
      "/label/other",
    );
  });

  it("shows the done and archived ones when asked", async () => {
    show();
    await userEvent.click(
      screen.getByLabelText(/Show done and archived \(2\)/),
    );
    expect(screen.getByRole("link", { name: "Old shoot" })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Pick location" }),
    ).toBeInTheDocument();
  });

  it("says when the label no longer exists", () => {
    show("gone");
    expect(
      screen.queryByRole("heading", { name: /Label/ }),
    ).not.toBeInTheDocument();
  });
});
