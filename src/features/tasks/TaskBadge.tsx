import { TASK_STATUSES, TASK_TONES } from "../../lib/constants";

export const TaskBadge = ({ status }: { status: string }) => (
  <span className={`status tone-${TASK_TONES[status]}`}>{TASK_STATUSES[status]}</span>
);
