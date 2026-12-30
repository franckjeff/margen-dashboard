import { setUiValue } from "../../lib/uiState";

// A task's page: #/tasks/42, by its number, a short link to share. Its old #/tasks/<id> links still open it.
export const taskPath = (task: { number: number }) => `/tasks/${task.number}`;

// How My tasks groups tasks, like Asana: by when they're due. Done tasks go under Completed.

export type DueGroup = "overdue" | "today" | "week" | "later" | "none" | "done";

export const DUE_GROUPS: Record<DueGroup, string> = {
  overdue: "Overdue",
  today: "Today",
  week: "Next 7 days",
  later: "Later",
  none: "No due date",
  done: "Completed",
};

// Today as "YYYY-MM-DD" where the user is, like the due dates.
export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + days);
  return localDay(date);
};

type Groupable = { status: string; due_date: string | null };

export function dueGroup(task: Groupable, today = localDay()): DueGroup {
  if (task.status === "done") return "done";
  if (!task.due_date) return "none";
  if (task.due_date < today) return "overdue";
  if (task.due_date === today) return "today";
  if (task.due_date <= addDays(today, 7)) return "week";
  return "later";
}

// A design someone sent this person to review. The task is theirs until they've decided.
type Reviewable = { status: string; assignee_id: string | null; design?: { state: string | null; designer_id: string | null } | null };
export const isToReview = (task: Reviewable, userId: string | null | undefined) =>
  task.status !== "done" && task.design?.state === "in_review" && task.assignee_id === userId && task.design.designer_id !== userId;

// Who a clone starts with: a design task's Designer, even while it's with whoever reviews it.
export const cloneAssignee = (task: { assignee_id: string | null; design?: { designer_id: string | null } | null }) => task.design?.designer_id ?? task.assignee_id;
// A date still to come is kept; a past one would make the clone late from the start.
export const cloneDueDate = (task: { due_date: string | null }, today = localDay()) => (task.due_date && task.due_date >= today ? task.due_date : null);

export const isOverdue = (task: Groupable, today = localDay()) => dueGroup(task, today) === "overdue";

// The tasks in each group, in the groups' order. Each group keeps the order it was given (due soonest first).
export function groupTasks<T extends Groupable>(tasks: T[], today = localDay()) {
  const groups = Object.keys(DUE_GROUPS) as DueGroup[];
  return groups.map((group) => ({ group, tasks: tasks.filter((t) => dueGroup(t, today) === group) }));
}

// A person's name for a task: first and last name, or their email.
export const personName = (p: { first_name: string | null; last_name: string | null; email: string | null } | null) =>
  p ? [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.email || "Someone" : "Nobody";

// Who a task is for, or null for nobody yet. Only admins read other people's profiles, so for everyone else the name
// kept on the task is used.
export const ownerName = (t: { assignee_id: string | null; assignee: Parameters<typeof personName>[0]; assignee_name: string | null }) =>
  t.assignee_id ? (t.assignee ? personName(t.assignee) : (t.assignee_name ?? "Someone")) : null;

// The view Tasks shows, and what the links to Tasks do on a click: start on the user's own. A Ctrl or Cmd click opens
// a new tab, which starts there by itself.
export type TasksView = "mine" | "given" | "all";
export const TASKS_VIEW = "tasksView";
export const openMyTasks = (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) setUiValue<TasksView>(TASKS_VIEW, "mine");
};
