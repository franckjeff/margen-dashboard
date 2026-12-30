import type { HistoryChanges } from "../../components/SentenceHistory";
import type { Step } from "../../components/StepLine";
import { LEAD_STATUSES } from "../../lib/constants";
import { formatDate } from "../../lib/format";

const STEPS = ["new", "contacted", "qualified", "converted"];

// A lead's steps, from New to Converted; null for a lost one.
export function leadSteps(lead: { status: string; created_at: string }): Step[] | null {
  const at = STEPS.indexOf(lead.status);
  if (at < 0) return null;
  const last = STEPS.length - 1;
  return STEPS.map((key, i) => ({
    key,
    label: LEAD_STATUSES[key],
    state: i < at || at === last ? "done" : i === at ? "current" : "later",
    note: i === 0 ? (at === 0 ? "Not contacted yet" : formatDate(lead.created_at)) : undefined,
    waits: at === 0 && i === 0,
  }));
}

// What happened to a lead, after the person's name.
export function leadSentence({ action, changes }: { action: string; changes: HistoryChanges }): string {
  if (action === "created") return "added the lead";
  if (!changes.status) return "changed the lead";
  const to = String(changes.status.to);
  return to === "new" ? "moved it back to New" : `marked it ${(LEAD_STATUSES[to] ?? to).toLowerCase()}`;
}
