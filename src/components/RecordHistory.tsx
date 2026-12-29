import { useRecordHistory, type HistorySubject } from "../data/queries";
import { BUG_STATUSES, LEAD_STATUSES, PROJECT_STATUSES, TASK_STATUSES, CATEGORIES, POST_STATUSES, POST_TYPES, RATIOS } from "../lib/constants";
import { formatDay } from "../lib/format";
import { Count, DateTime } from "./ui";

// What the record_events trigger records for each kind of record, in the order they're listed, and how each status reads.
const RECORDS: Record<HistorySubject, { fields: Record<string, string>; statuses: Record<string, string> }> = {
  task_id: {
    fields: { title: "Title", status: "Status", due_date: "Due", assignee: "Assigned to", order: "Order", project: "Project", description: "Description", design: "Design" },
    statuses: TASK_STATUSES,
  },
  // A task, call or Delegate Admin joining the project shows as "None → it", leaving as "it → None".
  project_id: {
    fields: {
      name: "Name",
      status: "Status",
      due_date: "Due",
      owner: "Owner",
      admins_only: "Admins only",
      description: "Description",
      task: "Task",
      call: "Call",
      delegate: "Delegate Admin",
    },
    statuses: PROJECT_STATUSES,
  },
  lead_id: {
    fields: {
      first_name: "First name",
      last_name: "Last name",
      status: "Status",
      organization_name: "Organization",
      email: "Email",
      phone: "Phone",
      state: "State",
      country: "Country",
      source: "Source",
    },
    statuses: LEAD_STATUSES,
  },
  bug_report_id: {
    fields: {
      title: "Title",
      status: "Status",
      resolution: "Closing note",
      fixed_in: "Fixed in version",
      description: "What happened",
      expected: "Expected instead",
    },
    statuses: BUG_STATUSES,
  },
  social_post_id: {
    fields: {
      status: "Status",
      post_date: "Date",
      post_time: "Time",
      event: "Event",
      title: "Title",
      type: "Type",
      category: "Category",
      ratio: "Ratio",
      pictures: "Pictures",
      caption: "Caption",
      hashtags: "Hashtags",
      mentions: "Accounts to tag",
      product_name: "Product",
      product_link: "Product link",
      internal_notes: "Internal notes",
      posted_link: "Instagram link",
    },
    statuses: POST_STATUSES,
  },
};
// A post's type, category and ratio, as its form names them.
const POST_VALUES: Record<string, Record<string, string>> = {
  type: POST_TYPES,
  category: CATEGORIES,
  ratio: Object.fromEntries(Object.entries(RATIOS).map(([k, r]) => [k, r.label])),
};

export function recordHistoryValue(column: HistorySubject, field: string, value: unknown): string {
  if (value == null || value === "") return "None";
  if (field === "status") return RECORDS[column].statuses[value as string] ?? String(value);
  if (column === "social_post_id" && field in POST_VALUES) return POST_VALUES[field][String(value)] ?? String(value);
  if (field === "due_date" || field === "post_date") return formatDay(String(value));
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

const Arrow = () => <span className="muted">→</span>;

// What joins or leaves a project (a task, call or Delegate Admin) reads "Task added: X" or "Task removed: X".
const JOINS = ["task", "call", "delegate"];
function joinChange(column: HistorySubject, field: string, change: { from?: unknown; to?: unknown }, label: string) {
  // What happened to a design is a sentence of its own: "V2 sent for review to Franck".
  if (column === "task_id" && field === "design") return <>{String(change.to ?? "")}</>;
  if (column !== "project_id" || !JOINS.includes(field)) return null;
  const [verb, value] = change.to != null && change.to !== "" ? ["added", change.to] : ["removed", change.from];
  return (
    <>
      <span className="muted">
        {label} {verb}:
      </span>{" "}
      {String(value ?? "")}
    </>
  );
}

// Every change to a lead, task or bug report, newest first, with who made it. Written by a database trigger, so
// changes from emails and the website's forms show too ("System" when no one was signed in). Records added before
// the history started only show the changes since. Long texts are only said to have changed.
export function RecordHistory({ column, id }: { column: HistorySubject; id: string }) {
  const events = useRecordHistory(column, id);
  const list = events.data ?? [];
  const { fields: labels } = RECORDS[column];
  return (
    <>
      <h2>
        History <Count n={list.length} />
      </h2>
      {list.length ? (
        <ol className="notes-list">
          {list.map((e) => {
            const fields = Object.keys(labels).filter((field) => field in e.changes);
            return (
              <li key={e.id} className="note audit-event">
                <div className="note-meta">
                  <DateTime value={e.changed_at} />
                  <span className="note-author">{e.changed_by_name ?? e.author?.email ?? "System"}</span>
                </div>
                {e.action === "created" ? (
                  <p className="note-body">
                    Added as <strong>{recordHistoryValue(column, "status", e.changes.status?.to)}</strong>
                  </p>
                ) : (
                  <>
                    {!fields.every((field) => joinChange(column, field, e.changes[field], "")) && <p className="note-body strong">Changed</p>}
                    <ul className="audit-changes">
                      {fields.map((field) => {
                        const change = e.changes[field];
                        const joined = joinChange(column, field, change, labels[field]);
                        if (joined) return <li key={field}>{joined}</li>;
                        return (
                          <li key={field}>
                            <span className="muted">{labels[field]}:</span>{" "}
                            {"from" in change || "to" in change ? (
                              <>
                                <span className="pre-line">{recordHistoryValue(column, field, change.from)}</span> <Arrow />{" "}
                                <span className="pre-line">{recordHistoryValue(column, field, change.to)}</span>
                              </>
                            ) : (
                              "changed"
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">{events.isPending ? "Loading…" : "No changes recorded yet."}</p>
      )}
    </>
  );
}
