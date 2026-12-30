import { plural } from "../lib/format";
import { todayIso } from "./DatePicker";

// The top of a record's page: its steps as a line, and the days that matter to it. An order's and a task's page use it.

// waits: someone has to act for the order to move on. warn: something to look at on a step already done.
export type Step = { key: string; label: string; state: "done" | "current" | "later"; note?: string; waits?: boolean; warn?: string };

const STATE_NAMES = { done: "Done", current: "Now", later: "Later" };

// "In 24 days", counted from today, for the day something is needed.
export function daysAway(day: string, today = todayIso()): string {
  const n = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return n > 0 ? `In ${n} days` : `${plural(-n, "day")} ago`;
}

export const formatLongDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });

export function StepLine({ steps }: { steps: Step[] }) {
  return (
    <ol className="step-line">
      {steps.map((s) => (
        <li key={s.key} className={s.state} aria-current={s.state === "current" ? "step" : undefined}>
          <span className="step-dot" aria-hidden="true" />
          <div>
            <strong>
              {s.label}
              <span className="sr-only"> ({STATE_NAMES[s.state]})</span>
            </strong>
            {s.note && <span className={s.waits ? "step-note waits" : "step-note"}>{s.note}</span>}
            {s.warn && <span className="step-note waits">{s.warn}</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}
