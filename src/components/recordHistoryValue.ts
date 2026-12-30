import type { HistorySubject } from "../data/queries";
import { BUG_STATUSES, CATEGORIES, LEAD_STATUSES, POST_STATUSES, POST_TYPES, PROJECT_STATUSES, RATIOS, TASK_STATUSES } from "../lib/constants";
import { formatDay } from "../lib/format";

// How each kind of record's status reads.
const STATUSES: Record<HistorySubject, Record<string, string>> = {
  task_id: TASK_STATUSES,
  project_id: PROJECT_STATUSES,
  lead_id: LEAD_STATUSES,
  bug_report_id: BUG_STATUSES,
  social_post_id: POST_STATUSES,
};
// A post's type, category and ratio, as its form names them.
const POST_VALUES: Record<string, Record<string, string>> = {
  type: POST_TYPES,
  category: CATEGORIES,
  ratio: Object.fromEntries(Object.entries(RATIOS).map(([k, r]) => [k, r.label])),
};

// A value the record_events trigger recorded, as the record's page shows it.
export function recordHistoryValue(column: HistorySubject, field: string, value: unknown): string {
  if (value == null || value === "") return "None";
  if (field === "status") return STATUSES[column][value as string] ?? String(value);
  if (column === "social_post_id" && field in POST_VALUES) return POST_VALUES[field][String(value)] ?? String(value);
  if (field === "due_date" || field === "post_date") return formatDay(String(value));
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}
