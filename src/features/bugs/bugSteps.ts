import type { HistoryChanges } from "../../components/SentenceHistory";
import type { Step } from "../../components/StepLine";
import type { BugReport } from "../../data/queries";
import { CLOSED_BUG_STATUSES } from "../../lib/constants";
import { formatDate } from "../../lib/format";

// A report's steps: sent, looked at (or waiting for an answer), then fixed, done or closed.
export function bugSteps(bug: Pick<BugReport, "kind" | "status" | "created_at" | "closed_at" | "fixed_in" | "reporter_name">, { mine, admin }: { mine: boolean; admin: boolean }): Step[] {
  const suggestion = bug.kind === "feature";
  const closed = CLOSED_BUG_STATUSES.includes(bug.status);
  const waiting = bug.status === "waiting";
  const end = bug.status === "closed" ? "Closed" : suggestion ? "Done" : "Fixed";
  return [
    { key: "sent", label: suggestion ? "Suggested" : "Reported", state: "done", note: formatDate(bug.created_at) },
    {
      key: "open",
      label: waiting ? "Waiting for an answer" : "With MARGEN",
      state: closed ? "done" : "current",
      note: closed ? undefined : waiting ? (mine ? "From you, in the notes" : `From ${bug.reporter_name ?? "the person who sent it"}`) : admin ? "To look at" : "We're looking at it",
      waits: !closed && (waiting ? mine : admin),
    },
    {
      key: "end",
      label: end,
      state: closed ? "done" : "later",
      note: closed ? [bug.closed_at && formatDate(bug.closed_at), bug.fixed_in && `in version ${bug.fixed_in}`].filter(Boolean).join(", ") || undefined : undefined,
    },
  ];
}

// What happened to a report, after the person's name.
export function bugSentence(suggestion: boolean) {
  return ({ action, changes }: { action: string; changes: HistoryChanges }): string => {
    if (action === "created") return suggestion ? "suggested it" : "reported it";
    if (!changes.status) return "changed the report";
    const { from, to } = changes.status;
    if (to === "waiting") return "asked a question";
    if (to === "fixed") return suggestion ? "marked it done" : "marked it fixed";
    if (to === "closed") return "closed it";
    return CLOSED_BUG_STATUSES.includes(String(from)) ? "reopened it" : "has the answer, and it's back with MARGEN";
  };
}
