import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { NoticeProvider } from "../../components/Notice";
import { resetUiState } from "../../lib/uiState";
import { localDay, openMyTasks } from "./tasks";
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
  project_id: null,
  project: null,
  assignee_name: null,
  created_by: "boss",
  created_by_name: "Sam Boss",
  completed_at: null,
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
};
const me = { first_name: "Me", last_name: "Myself", email: "me@example.com" };
const tasks = [
  { ...base, id: "t1", number: 1, title: "Send size chart", status: "todo", due_date: day(-2), assignee_id: "me", assignee: me },
  {
    ...base,
    id: "t2", number: 2,
    title: "Call the factory",
    status: "in_progress",
    due_date: day(0),
    assignee_id: "me",
    assignee: me,
    project_id: "p1",
    project: { name: "Kit launch" },
  },
  { ...base, id: "t3", number: 3, title: "Old thing", status: "done", due_date: day(-9), assignee_id: "me", assignee: me },
  {
    ...base,
    id: "t4", number: 4,
    title: "Someone else's",
    status: "todo",
    due_date: null,
    assignee_id: "other",
    assignee: { first_name: "Ana", last_name: "Lopes", email: null },
  },
  {
    ...base,
    id: "t5", number: 5,
    title: "Check the samples",
    status: "todo",
    due_date: null,
    created_by: "me",
    assignee_id: "other",
    assignee: { first_name: "Ana", last_name: "Lopes", email: null },
  },
];

// The database lists only active admin, Marketing, Designer and factory users.
const person = (id: string, first_name: string, role: string) => ({ id, first_name, last_name: "Test", email: null, role, factory_id: null, factory_name: null });
const people = [person("me", "Me", "admin"), person("mk", "Mia", "marketing"), person("ds", "Dan", "designer")];
const project = (id: string, name: string, owner_id: string) => ({
  id,
  name,
  owner_id,
  owner_name: null,
  created_by: owner_id,
  created_by_name: null,
  description: null,
  due_date: null,
  status: "active",
  created_at: "",
  updated_at: "",
  delegates: [],
});
const projects = [project("p1", "Kit launch", "mk"), project("p2", "Website", "boss")];

vi.mock("../../data/queries", async (original) => ({
  ...(await original<typeof import("../../data/queries")>()),
  useTasks: () => ({ data: tasks, isPending: false, isError: false }),
  useProjectPeople: () => ({ data: people, isPending: false, isError: false }),
  useProjects: () => ({ data: projects, isPending: false, isError: false }),
  useOpenOrders: () => ({ data: [], isPending: false, isError: false }),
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
  signedIn.userId = "me";
});

// Picks a view in the Show list: My tasks (where Tasks opens), All tasks or Given by me.
const show = (user: ReturnType<typeof userEvent.setup>, view: string) => user.selectOptions(screen.getByRole("combobox", { name: "Show" }), view);

describe("All tasks", () => {
  it("lists every task, with who has it, when it's due and when it was created", async () => {
    renderPage();
    await show(userEvent.setup(), "All tasks");
    const row = screen.getByRole("link", { name: "Someone else's" }).closest("tr")!;
    expect(within(row).getByText("Ana Lopes")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Due date/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Created/ })).toBeInTheDocument();
  });

  it("filters by owner instead of a search box", async () => {
    const user = userEvent.setup();
    renderPage();
    await show(user, "All tasks");
    expect(screen.queryByRole("searchbox", { name: "Search tasks" })).not.toBeInTheDocument();
    const owners = screen.getByRole("combobox", { name: "Filter by owner" });
    expect(within(owners).getAllByRole("option").map((o) => o.textContent)).toEqual(["All owners", "Ana Lopes", "Me Myself"]);
    await user.selectOptions(owners, "Ana Lopes");
    expect(screen.getByRole("link", { name: "Someone else's" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Send size chart" })).not.toBeInTheDocument();
  });

  // Marketing reads every task, but not other people's profiles: only the name kept on the task.
  it("names the owners for someone who can't read their profiles", async () => {
    signedIn.role = "marketing";
    tasks.push({ ...tasks[3], id: "t6", title: "Draw the hats", assignee_id: "rich", assignee: null, assignee_name: "Rich Drawer" } as never);
    try {
      const user = userEvent.setup();
      renderPage();
      await show(user, "All tasks");
      const owners = screen.getByRole("combobox", { name: "Filter by owner" });
      expect(within(owners).queryByRole("option", { name: "Nobody" })).not.toBeInTheDocument();
      await user.selectOptions(owners, "Rich Drawer");
      const row = screen.getByRole("link", { name: "Draw the hats" }).closest("tr")!;
      expect(within(row).getByText("Rich Drawer")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Send size chart" })).not.toBeInTheDocument();
    } finally {
      tasks.pop();
    }
  });

  it("keeps the filters when switching to My tasks", async () => {
    const user = userEvent.setup();
    renderPage();
    await show(user, "All tasks");
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by project" }), "Kit launch");
    await show(user, "My tasks");
    expect(screen.getByRole("combobox", { name: "Filter by project" })).toHaveDisplayValue("Kit launch");
    // My tasks is all the user's own: no owner filter, and no search box.
    expect(screen.queryByRole("combobox", { name: "Filter by owner" })).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Call the factory" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Send size chart" })).not.toBeInTheDocument();
  });

  it("filters by project, with no assignee or automation filter", async () => {
    const user = userEvent.setup();
    renderPage();
    await show(user, "All tasks");
    expect(screen.queryByRole("combobox", { name: "Filter by assignee" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Filter by automation" })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by project" }), "Kit launch");
    expect(screen.getByRole("link", { name: "Call the factory" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Send size chart" })).not.toBeInTheDocument();
  });
});

describe("My tasks", () => {
  it("is where Tasks opens, without anyone else's tasks", () => {
    renderPage();
    expect(screen.getByRole("combobox", { name: "Show" })).toHaveDisplayValue("My tasks");
    expect(screen.getByRole("link", { name: "Send size chart" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Someone else's" })).not.toBeInTheDocument();
  });

  it("is back on a click on Tasks in the menu, not on a Ctrl click, which opens a new tab", async () => {
    renderPage();
    await show(userEvent.setup(), "All tasks");
    const click = (ctrlKey: boolean) => act(() => openMyTasks({ ctrlKey, metaKey: false, shiftKey: false }));
    click(true);
    expect(screen.getByRole("combobox", { name: "Show" })).toHaveDisplayValue("All tasks");
    click(false);
    expect(screen.getByRole("combobox", { name: "Show" })).toHaveDisplayValue("My tasks");
  });

  it("groups my own tasks by when they're due, with Completed folded away", async () => {
    const user = userEvent.setup();
    renderPage();
    await show(user, "My tasks");
    expect(screen.getByRole("heading", { name: /Overdue/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Today/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Send size chart" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Someone else's" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Old thing" })).not.toBeInTheDocument();
    // Not done is the status filter's choice, shared with All tasks: All statuses brings back Completed, folded away.
    expect(screen.queryByRole("button", { name: /Completed/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Filter by status" }), "All statuses");
    await user.click(screen.getByRole("button", { name: /Completed/ }));
    expect(screen.getByRole("link", { name: "Old thing" })).toBeInTheDocument();
  });

  it("marks a task done with its round tick", async () => {
    const user = userEvent.setup();
    renderPage();
    await show(user, "My tasks");
    await user.click(screen.getByRole("button", { name: "Mark Send size chart done" }));
    expect(update).toHaveBeenCalledWith("t1", { status: "done" });
  });

  it("shows admins the tasks they gave to others, by who has them", async () => {
    const user = userEvent.setup();
    renderPage();
    await show(user, "Given by me");
    const ana = screen.getByRole("heading", { name: /Ana Lopes/ }).closest(".task-group")! as HTMLElement;
    expect(within(ana).getByRole("link", { name: "Check the samples" })).toBeInTheDocument();
    // Someone else gave Ana that one, and the admin's own tasks aren't given to anyone else.
    expect(screen.queryByRole("link", { name: "Someone else's" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Send size chart" })).not.toBeInTheDocument();
  });

  it("gives factory users no Given by me and no Add", () => {
    signedIn.role = "factory";
    renderPage();
    expect(screen.queryByRole("option", { name: "Given by me" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add" })).not.toBeInTheDocument();
  });

  it("lets factory users add tasks once their factory has a project", () => {
    signedIn.role = "factory";
    projects.push({ ...project("p3", "Sample run", "me"), factory_id: "f1" } as (typeof projects)[number]);
    try {
      renderPage();
      expect(screen.getByRole("link", { name: "Add" })).toBeInTheDocument();
    } finally {
      projects.pop();
    }
  });
});

describe("By project", () => {
  it("shows my tasks by project, then those in none", async () => {
    const user = userEvent.setup();
    renderPage();
    await show(user, "My tasks");
    await user.click(screen.getByRole("button", { name: "By project" }));
    const launch = screen.getByRole("heading", { name: /Kit launch/ }).closest(".task-group")! as HTMLElement;
    expect(within(launch).getByRole("link", { name: "Call the factory" })).toBeInTheDocument();
    const none = screen.getByRole("heading", { name: /No project/ }).closest(".task-group")! as HTMLElement;
    expect(within(none).getByRole("link", { name: "Send size chart" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Someone else's" })).not.toBeInTheDocument();
  });
});

describe("Adding a task", () => {
  it("offers admins, Marketing and Designer users, each under their heading", () => {
    renderPage("/tasks/new", "new");
    const menu = screen.getByRole("combobox", { name: "Assigned to" });
    const heading = (label: string) => menu.querySelector(`optgroup[label="${label}"]`) as HTMLElement;
    expect(within(heading("Marketing")).getByRole("option", { name: "Mia Test · Marketing" })).toBeInTheDocument();
    expect(within(heading("Designers")).getByRole("option", { name: "Dan Test · Designer" })).toBeInTheDocument();
  });

  it("offers admins every active project, or none", () => {
    renderPage("/tasks/new", "new");
    const menu = screen.getByRole("combobox", { name: /Project/ });
    expect(within(menu).getByRole("option", { name: "Not in a project" })).toBeInTheDocument();
    expect(within(menu).getByRole("option", { name: "Website" })).toBeInTheDocument();
  });

  it("offers a Marketing user only the projects they manage, and no order", () => {
    signedIn.role = "marketing";
    signedIn.userId = "mk";
    renderPage("/tasks/new", "new");
    const menu = screen.getByRole("combobox", { name: /Project/ });
    expect(within(menu).getByRole("option", { name: "Kit launch" })).toBeInTheDocument();
    expect(within(menu).queryByRole("option", { name: "Website" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Order/ })).not.toBeInTheDocument();
  });
});

describe("A task's page", () => {
  it("links to its project", () => {
    renderPage("/tasks/2", "2");
    expect(screen.getByRole("link", { name: "Kit launch" })).toHaveAttribute("href", "/projects/p1");
  });

  it("lets the Marketing user managing its project edit it", () => {
    signedIn.role = "marketing";
    signedIn.userId = "mk";
    renderPage("/tasks/2", "2");
    expect(screen.getAllByRole("link", { name: "Edit" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("offers no status change to a Marketing user who can't change the task", () => {
    signedIn.role = "marketing";
    signedIn.userId = "mk";
    renderPage("/tasks/4", "4");
    expect(screen.getByRole("heading", { name: /Someone else's/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark done" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Task status" })).not.toBeInTheDocument();
  });

  it("lets a factory user change the status but not edit or delete", () => {
    signedIn.role = "factory";
    renderPage("/tasks/1", "1");
    expect(screen.getByRole("heading", { name: /Send size chart/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark done" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Task status" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });
});
