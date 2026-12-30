import { useState } from "react";
import { recordHistoryValue } from "../../components/RecordHistory";
import { Count, DateTime } from "../../components/ui";
import { useRecordHistory } from "../../data/queries";
import { taskSentences } from "./taskSentences";

const FIELDS: Record<string, string> = { title: "Title", due_date: "Due", order: "Order", project: "Project", description: "Description" };
// How many show before "Show all".
const FIRST = 6;

// Every change to the task, newest first, as sentences. Written by database triggers.
export function TaskHistory({ taskId }: { taskId: string }) {
  const events = useRecordHistory("task_id", taskId);
  const own = events.data ?? [];
  const [all, setAll] = useState(false);
  return (
    <>
      <h2>
        History {!events.isPending && <Count n={own.length} />}
      </h2>
      {own.length ? (
        <ol className="history-list">
          {(all ? own : own.slice(0, FIRST)).map((e) => {
            const listed = e.action === "created" ? [] : Object.keys(FIELDS).filter((f) => f in e.changes);
            return (
              <li key={e.id}>
                <p>
                  <span className="strong">{e.changed_by_name ?? e.author?.email ?? "System"}</span> {taskSentences(e)}
                </p>
                <p className="muted small">
                  <DateTime value={e.changed_at} />
                </p>
                {listed.length > 0 && (
                  <ul className="audit-changes">
                    {listed.map((f) => {
                      const { from, to } = e.changes[f];
                      return (
                        <li key={f}>
                          <span className="muted">{FIELDS[f]}:</span>{" "}
                          {"from" in e.changes[f] || "to" in e.changes[f] ? (
                            <>
                              <span className="pre-line">{recordHistoryValue("task_id", f, from)}</span> <span className="muted">→</span>{" "}
                              <span className="pre-line">{recordHistoryValue("task_id", f, to)}</span>
                            </>
                          ) : (
                            "changed"
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">{events.isPending ? "Loading…" : "No changes recorded yet."}</p>
      )}
      {!all && own.length > FIRST && (
        <button type="button" className="link-button" onClick={() => setAll(true)}>
          Show all {own.length}
        </button>
      )}
    </>
  );
}
