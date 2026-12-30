import { useSignedIn } from "../../auth/AuthProvider";
import { daysAway } from "../../components/StepLine";
import { Dash } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import type { Task } from "../../data/queries";
import { formatDay } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";
import { finishedByApproval } from "./taskRights";
import { isOverdue } from "./tasks";

// The pieces of a task row shared by the Tasks page and the Dashboard.

export const DueDate = ({ task }: { task: Task }) =>
  task.due_date ? <span className={isOverdue(task) ? "due overdue" : "due"}>{formatDay(task.due_date)}</span> : <Dash />;

// "15 days late", "Today" or "In 5 days".
export const dueIn = (day: string, today?: string) => daysAway(day, today).replace(/ago$/, "late");

// When a task is due, with how far off that is under it while it's open.
export function DueWithDays({ task }: { task: Task }) {
  if (!task.due_date) return <span className="muted">No date</span>;
  return (
    <span className="due-days">
      <DueDate task={task} />
      {task.status !== "done" && <span className={isOverdue(task) ? "small overdue" : "small muted"}>{dueIn(task.due_date)}</span>}
    </span>
  );
}

// Marks a task done, or back to do.
export function useToggleDone() {
  return useDbAction({
    tables: ["tasks"],
    run: async (task: Task) =>
      expectRows(
        unwrap(
          await supabase
            .from("tasks")
            .update({ status: task.status === "done" ? "todo" : "done" })
            .eq("id", task.id)
            .select("id"),
        ),
        `"${task.title}" wasn't changed. You may not have permission.`,
      ),
    success: (task) => (task.status === "done" ? `"${task.title}" is open again.` : `"${task.title}" is done.`),
    failure: (task) => `Couldn't change "${task.title}"`,
  });
}

// The round tick in front of a task. Someone who can't change the task (a Marketing user looking at another's
// project) sees it without being able to click it.
export function DoneTick({ task, toggle, canChange = true }: { task: Task; toggle: ReturnType<typeof useToggleDone>; canChange?: boolean }) {
  const { role } = useSignedIn();
  const done = task.status === "done";
  const byApproval = finishedByApproval(task, role);
  if (!canChange || byApproval)
    return (
      <span className={done ? "task-tick done" : "task-tick"} role="img" aria-label={done ? "Done" : "Not done"} title={byApproval && !done ? "Done once its design is approved" : undefined}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M7 12.5l3.2 3.2L17 9" />
        </svg>
      </span>
    );
  return (
    <button
      type="button"
      className={done ? "task-tick done" : "task-tick"}
      aria-pressed={done}
      aria-label={done ? `Reopen ${task.title}` : `Mark ${task.title} done`}
      title={done ? "Reopen" : "Mark done"}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate(task)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 12.5l3.2 3.2L17 9" />
      </svg>
    </button>
  );
}

// The project a task belongs to, the same on every task list: first among the row's details, or No project.
export function TaskProject({ task }: { task: { project?: { name: string } | null } }) {
  return <span className="muted task-project">{task.project?.name ?? "No project"}</span>;
}
