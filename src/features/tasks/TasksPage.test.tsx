import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { resetUiState } from "../../lib/uiState";
import { localDay } from "./tasks";
import { TasksPage } from "./TasksPage";

const signedIn = vi.hoisted(() => ({ userId: "me", role: "admin" }));
const update = vi.hoisted(() => vi.fn());
const upsert = vi.hoisted(() => vi.fn());

vi.mock("../../auth/AuthProvider", () => ({ useSignedIn: () => signedIn }));
vi.mock("../../lib/supabase", async (original) => ({
  ...(await original<typeof import("../../lib/supabase")>()),
  supabase: {
    from: () => ({
      upsert: async (row: object) => {
        upsert(row);
        return { data: null, error: null };
      },
      update: (row: object) => ({
        eq: (_: string, id: string) => ({
          select: async () => {
            update(id, row);
            return { data: [{ id }], error: null };
          },
        }),
      }),
    }),
  },
}));

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return localDay(d);
};
const base = {
  description: null,
  order_id: null,
  order: null,
  created_by: "boss",
  created_by_name: "Sam Boss",
  completed_at: null,
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
};
const me = { first_name: "Me", last_name: "Myself", email: "me@example.com" };
const tasks = [
  { ...base, id: "t1", title: "Send size chart", status: "todo", due_date: day(-2), assignee_id: "me", assignee: me },
  { ...base, id: "t2", title: "Call the factory", status: "in_progress", due_date: day(0), assignee_id: "me", assignee: me },
  { ...base, id: "t3", title: "Old thing", status: "done", due_date: day(-9), assignee_id: "me", assignee: me },
  {
    ...base,
    id: "t4",
    title: "Someone else's",
    status: "todo",
    due_date: null,
    assignee_id: "other",
    assignee: { first_name: "Ana", last_name: "Lopes", email: null },
  },
  {
    ...base,
    id: "t5",
    title: "Check the samples",
    status: "todo",
    due_date: null,
    created_by: "me",
    assignee_id: "other",
    assignee: { first_name: "Ana", last_name: "Lopes", email: null },
  },
];

const person = (id: string, first_name: string, role: string, disabled_at: string | null = null) => ({
  id,
  first_name,
  last_name: "Test",
  email: null,
  role,
  factory_id: null,
  disabled_at,
});
const people = [
  person("me", "Me", "admin"),
  person("mk", "Mia", "marketing"),
  person("ds", "Dan", "designer"),
  person("cl", "Cleo", "client"),
  person("old", "Olga", "marketing", "2026-11-01T00:00:00Z"),
];

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useTasks: () => ({ data: tasks, isPending: false, isError: false }),
  useUsers: () => ({ data: people, isPending: false, isError: false }),
  useFactories: () => ({ data: [], isPending: false, isError: false }),
  useOpenOrders: () => ({ data: [], isPending: false, isError: false }),
  useTaskGroups: () => ({ data: [{ id: "g1", name: "Factory", tasks: [{ task_id: "t2" }] }, { id: "g2", name: "Products", tasks: [] }], isPending: false, isError: false }),
}));

const renderPage = (path = "/tasks", id?: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NoticeProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/tasks/new" element={<TasksPage id="new" />} />
            <Route path="/tasks/:id" element={<TasksPage id={id} />} />
          </Routes>
        </MemoryRouter>
      </NoticeProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  resetUiState();
  update.mockReset();
  upsert.mockReset();
  signedIn.role = "admin";
});

describe("My tasks", () => {
  it("groups my own tasks by when they're due, with Completed folded away", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(screen.getByRole("heading", { name: /Overdue/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Today/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Send size chart" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Someone else's" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Old thing" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Completed/ }));
    expect(screen.getByRole("link", { name: "Old thing" })).toBeInTheDocument();
  });

  it("marks a task done with its round tick", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Mark Send size chart done" }));
    expect(update).toHaveBeenCalledWith("t1", { status: "done" });
  });

  it("shows admins everyone's tasks under All tasks", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "All tasks" }));
    const row = screen.getByRole("link", { name: "Someone else's" }).closest("tr")!;
    expect(within(row).getByText("Ana Lopes")).toBeInTheDocument();
  });

  it("shows admins the tasks they gave to others, by who has them", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "Given by me" }));
    const ana = screen.getByRole("heading", { name: /Ana Lopes/ }).closest(".task-group")! as HTMLElement;
    expect(within(ana).getByRole("link", { name: "Check the samples" })).toBeInTheDocument();
    // Someone else gave Ana that one, and the admin's own tasks aren't given to anyone else.
    expect(screen.queryByRole("link", { name: "Someone else's" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Send size chart" })).not.toBeInTheDocument();
  });

  it("gives factory users only their own tasks, with no Add or All tasks", () => {
    signedIn.role = "factory";
    renderPage();
    expect(screen.queryByRole("button", { name: "All tasks" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Given by me" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add" })).not.toBeInTheDocument();
  });
});

describe("My groups", () => {
  it("shows my tasks in my own groups, then those in none", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "My groups" }));
    const factory = screen.getByRole("heading", { name: /Factory/ }).closest(".task-group")! as HTMLElement;
    expect(within(factory).getByRole("link", { name: "Call the factory" })).toBeInTheDocument();
    const products = screen.getByRole("heading", { name: /Products/ }).closest(".task-group")! as HTMLElement;
    expect(within(products).getByText("No tasks to do in this group.")).toBeInTheDocument();
    const none = screen.getByRole("heading", { name: /Not in a group/ }).closest(".task-group")! as HTMLElement;
    expect(within(none).getByRole("link", { name: "Send size chart" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Someone else's" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add group" })).toBeInTheDocument();
  });

  it("moves a task into one of my groups", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "My groups" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Group of Send size chart" }), "Products");
    expect(upsert).toHaveBeenCalledWith({ user_id: "me", task_id: "t1", group_id: "g2" });
  });

  it("offers a new group's name box from the group menu", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "My groups" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Group of Send size chart" }), "New group…");
    expect(screen.getByRole("textbox", { name: "Group name" })).toBeInTheDocument();
  });
});

describe("Adding a task", () => {
  it("offers admins, Marketing and Designer users, but not clients or disabled accounts", () => {
    renderPage("/tasks/new", "new");
    const menu = screen.getByRole("combobox", { name: "Assigned to" });
    const heading = (label: string) => menu.querySelector(`optgroup[label="${label}"]`) as HTMLElement;
    expect(within(heading("Marketing")).getByRole("option", { name: "Mia Test · Marketing" })).toBeInTheDocument();
    expect(within(heading("Designers")).getByRole("option", { name: "Dan Test · Designer" })).toBeInTheDocument();
    expect(within(menu).queryByRole("option", { name: /Cleo/ })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("option", { name: /Olga/ })).not.toBeInTheDocument();
  });
});

describe("A task's page", () => {
  it("shows which of my groups it's in", () => {
    renderPage("/tasks/t2", "t2");
    expect(screen.getByRole("combobox", { name: "Group of Call the factory" })).toHaveValue("g1");
  });

  it("lets a factory user change the status but not edit or delete", () => {
    signedIn.role = "factory";
    renderPage("/tasks/t1", "t1");
    expect(screen.getByRole("heading", { name: /Send size chart/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark done" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Task status" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });
});
