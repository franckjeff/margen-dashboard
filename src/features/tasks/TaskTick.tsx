import { Dash } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import type { Task } from "../../data/queries";
import { formatDay } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";
import { isOverdue } from "./tasks";

// The pieces of a task row shared by the Tasks page and the Dashboard.

export const DueDate = ({ task }: { task: Task }) =>
  task.due_date ? <span className={isOverdue(task) ? "due overdue" : "due"}>{formatDay(task.due_date)}</span> : <Dash />;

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

// The round tick in front of a task.
export function DoneTick({ task, toggle }: { task: Task; toggle: ReturnType<typeof useToggleDone> }) {
  const done = task.status === "done";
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
