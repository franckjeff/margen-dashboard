import type { Task } from "../../data/queries";
import { TASK_STATUSES, TASK_TONES } from "../../lib/constants";

export const TaskBadge = ({ status }: { status: string }) => (
  <span className={`status tone-${TASK_TONES[status]}`}>{TASK_STATUSES[status]}</span>
);

// Where a design task's review stands, beside its status, for what's waiting on someone.
export const DesignBadge = ({ task }: { task: Pick<Task, "design"> }) =>
  task.design?.state === "in_review" ? (
    <span className="status tone-warn">In review</span>
  ) : task.design?.state === "changes_requested" ? (
    <span className="status tone-warn">Changes requested</span>
  ) : null;
