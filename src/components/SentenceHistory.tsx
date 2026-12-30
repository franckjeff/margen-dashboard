import { useState } from "react";
import { useRecordHistory, type HistorySubject } from "../data/queries";
import { recordHistoryValue } from "./recordHistoryValue";
import { Count, DateTime } from "./ui";

export type HistoryChanges = Record<string, { from?: unknown; to?: unknown }>;

// How many show before "Show all".
const FIRST = 6;

// Every change to a record, newest first, as sentences after the person's name. Written by database triggers ("System"
// when no one was signed in). fields: the changes listed below the sentence, with their names; the sentence tells the rest.
export function SentenceHistory({
  column,
  id,
  fields,
  sentence,
}: {
  column: HistorySubject;
  id: string;
  fields: Record<string, string>;
  sentence: (event: { action: string; changes: HistoryChanges }) => string;
}) {
  const events = useRecordHistory(column, id);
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
            const listed = e.action === "created" ? [] : Object.keys(fields).filter((f) => f in e.changes);
            return (
              <li key={e.id}>
                <p>
                  <span className="strong">{e.changed_by_name ?? e.author?.email ?? "System"}</span> {sentence(e)}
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
                          <span className="muted">{fields[f]}:</span>{" "}
                          {"from" in e.changes[f] || "to" in e.changes[f] ? (
                            <>
                              <span className="pre-line">{recordHistoryValue(column, f, from)}</span> <span className="muted">→</span>{" "}
                              <span className="pre-line">{recordHistoryValue(column, f, to)}</span>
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
