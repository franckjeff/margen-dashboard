import { Link } from "react-router";
import { Count } from "../../components/ui";
import { useTasks } from "../../data/queries";
import { LabelTags } from "../labels/labels";
import { DesignBadge, TaskBadge } from "../tasks/TaskBadge";
import { DueDate } from "../tasks/TaskTick";
import { ownerName, taskPath } from "../tasks/tasks";

// The tasks about an order, on its page for admins: the open ones first, soonest due on top, then the ones done.
export function OrderTasks({ orderId }: { orderId: string }) {
  const tasks = useTasks();
  const about = (tasks.data ?? []).filter((t) => t.order_id === orderId);
  const open = about.filter((t) => t.status !== "done");
  return (
    <>
      <h2>
        Tasks <Count n={open.length} />
      </h2>
      {about.length ? (
        <ul className="task-list">
          {[...open, ...about.filter((t) => t.status === "done")].map((t) => (
            <li key={t.id} className={t.status === "done" ? "task-row done" : "task-row"}>
              <Link to={taskPath(t)} className="task-title">
                {t.title}
              </Link>
              <span className="task-meta">
                <LabelTags links={t.labels} />
                <TaskBadge status={t.status} />
                <DesignBadge task={t} />
                <span className="muted">{ownerName(t) ?? "Nobody yet"}</span>
                {t.due_date && <DueDate task={t} />}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">
          {tasks.isPending ? "Loading…" : tasks.isError ? "The tasks couldn't be loaded." : "No tasks about this order. To put one here, choose the order in the task's Edit window."}
        </p>
      )}
    </>
  );
}
