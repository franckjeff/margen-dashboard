import { useSignedIn } from "../../auth/AuthProvider";
import { type Task, useVersionsInReview } from "../../data/queries";
import { TASK_STATUSES, TASK_TONES } from "../../lib/constants";

export const TaskBadge = ({ status }: { status: string }) => (
  <span className={`status tone-${TASK_TONES[status]}`}>{TASK_STATUSES[status]}</span>
);

// Where a design task's review stands, for what's waiting on someone: "V1 to review" for whoever reviews it.
export function DesignBadge({ task }: { task: Pick<Task, "id" | "design" | "assignee_id"> }) {
  const { userId } = useSignedIn();
  const state = task.design?.state;
  const version = useVersionsInReview(state === "in_review").data?.get(task.id);
  if (state === "changes_requested") return <span className="status tone-warn">Changes requested</span>;
  if (state !== "in_review") return null;
  return <span className="status tone-warn">{task.assignee_id === userId ? `${version ?? "Design"} to review` : `${version ?? "Design"} in review`}</span>;
}
