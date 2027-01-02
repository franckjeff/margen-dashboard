import { Link } from "react-router";
import { SearchBox, useSearch } from "../../components/ListPage";
import { Count, Dash, DateTime, loadingState } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import { useEmails, type Email } from "../../data/queries";
import { supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { KIND_LABELS } from "./kinds";
import { emailWarnings } from "./warnings";
import { bugPath } from "../bugs/bugs";
import { taskPath } from "../tasks/tasks";

const STATUS_LABELS: Record<string, string> = {
  pending: "Waiting",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  cancelled: "Cancelled",
  skipped: "Nobody to email",
};
const STATUS_TONES: Record<string, string> = {
  pending: "tone-accent",
  sending: "tone-accent",
  sent: "tone-success",
  failed: "tone-warn",
  cancelled: "tone-muted",
  skipped: "tone-warn",
};

const recipient = (e: Email) => e.recipient_name ?? e.recipient_email ?? "nobody";

function About({ email }: { email: Email }) {
  if (email.order) return <Link to={`/customs/${email.order.id}`} className="mono">{email.order.margen_order_id}</Link>;
  if (email.request) return <Link to={`/order-requests/${email.request.id}`}>{email.request.organization_name}</Link>;
  if (email.lead) return <Link to={`/leads/${email.lead.id}`}>{email.lead.organization_name ?? `${email.lead.first_name} ${email.lead.last_name}`}</Link>;
  if (email.sample) return <span className="muted">Sample</span>;
  if (email.note?.order) return <Link to={`/customs/${email.note.order.id}`} className="mono">{email.note.order.margen_order_id}</Link>;
  if (email.note?.athlete) return <Link to={`/athletes/${email.note.athlete.id}`}>{`${email.note.athlete.first_name} ${email.note.athlete.last_name}`}</Link>;
  if (email.task) return <Link to={taskPath(email.task)}>{email.task.title}</Link>;
  if (email.project) return <Link to={`/projects/${email.project.id}`}>{email.project.name}</Link>;
  if (email.bug) return <Link to={bugPath(email.bug)}>{email.bug.title}</Link>;
  if (email.meeting) return <Link to="/availability">{email.meeting.title}</Link>;
  // A meeting the admin isn't in: they can't read its title.
  if (email.meeting_id) return <span className="muted">A meeting</span>;
  return <span className="muted">Deleted</span>;
}

// Admins only: every email the app sends, newest first; how they're sent is on Email settings (EmailSettingsPage).
// Emails are queued by the database when
// something happens, and sent by the send-emails function (see supabase/migrations/*_email_outbox.sql).
export function EmailsPage() {
  const emails = useEmails();
  const { query, setQuery, matches } = useSearch();
  // "" shows every status.
  const [statusFilter, setStatusFilter] = useUiState<string>("emailsStatus", "");
  const all = emails.data ?? [];

  const change = useDbAction({
    tables: ["email_outbox"],
    run: async ({ email, retry }: { email: Email; retry: boolean }) =>
      expectRows(
        unwrap(
          await supabase
            .from("email_outbox")
            .update(
              retry
                ? { status: "pending", attempts: 0, send_after: new Date().toISOString(), last_error: null }
                : { status: "cancelled", last_error: "Cancelled by an admin." },
            )
            .eq("id", email.id)
            .select("id"),
        ),
        "The email wasn't changed. You may not have permission.",
      ),
    success: ({ email, retry }) => (retry ? `The email to ${recipient(email)} will be sent again.` : `Cancelled the email to ${recipient(email)}.`),
    failure: ({ retry }) => (retry ? "Couldn't send the email again" : "Couldn't cancel the email"),
  });

  const searchText = (e: Email) =>
    `${e.recipient_name ?? ""} ${e.recipient_email ?? ""} ${KIND_LABELS[e.kind] ?? e.kind} ${STATUS_LABELS[e.status] ?? e.status} ${e.order?.margen_order_id ?? ""} ${
      e.request?.organization_name ?? ""
    } ${e.lead ? `${e.lead.first_name} ${e.lead.last_name} ${e.lead.organization_name ?? ""}` : ""} ${
      e.note?.athlete ? `${e.note.athlete.first_name} ${e.note.athlete.last_name}` : ""
    } ${e.note?.order?.margen_order_id ?? ""} ${e.last_error ?? ""}`.toLowerCase();
  const visible = all.filter((e) => (!statusFilter || e.status === statusFilter) && matches(searchText(e)));
  const countOf = (status: string) => all.filter((e) => e.status === status).length;
  const warnings = emailWarnings(all);

  return (
    <>
      <div className="page-head">
        <h1>
          Email logs <Count n={all.length} />
        </h1>
        <select className="filter" aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label} ({countOf(value)})
            </option>
          ))}
        </select>
        <SearchBox value={query} onChange={setQuery} placeholder="Search emails" />
      </div>
      {warnings.length > 0 && (
        <section className="notice error email-warnings" role="status">
          <ul>
            {warnings.map((w) => (
              <li key={w.text}>
                {w.text}{" "}
                {statusFilter !== w.status && (
                  <button type="button" className="ghost small" onClick={() => setStatusFilter(w.status)}>
                    Show them
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card list">
        {loadingState([emails]) ??
          (all.length ? (
            <>
              {/* Status comes early and the long columns wrap, so it always shows. */}
              <table className="static email-log">
                <thead>
                  <tr>
                    <th>Queued</th>
                    <th>Status</th>
                    <th>Email</th>
                    <th>About</th>
                    <th>To</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((e) => (
                    <tr key={e.id}>
                      <td className="muted wrap-cell">
                        <DateTime value={e.created_at} />
                      </td>
                      <td className="wrap-cell">
                        <span className={`status ${STATUS_TONES[e.status] ?? ""}`}>{STATUS_LABELS[e.status] ?? e.status}</span>
                        {e.status === "sent" && e.sent_at && (
                          <div className="muted small">
                            <DateTime value={e.sent_at} />
                          </div>
                        )}
                        {e.status === "pending" && (
                          <div className="muted small">
                            {e.attempts > 0 && `Attempt ${e.attempts + 1}, `}after <DateTime value={e.send_after} />
                          </div>
                        )}
                        {e.last_error && e.status !== "sent" && <div className="muted small">{e.last_error}</div>}
                      </td>
                      <td className="wrap-cell">{KIND_LABELS[e.kind] ?? e.kind}</td>
                      <td className="wrap-cell">
                        <About email={e} />
                      </td>
                      <td>
                        {e.recipient_name ?? <Dash />}
                        {e.recipient_email && <div className="muted small">{e.recipient_email}</div>}
                      </td>
                      <td className="row-actions">
                        {(e.status === "pending" || e.status === "failed") && (
                          <button type="button" className="ghost small" disabled={change.isPending} onClick={() => change.mutate({ email: e, retry: false })}>
                            Cancel
                          </button>
                        )}
                        {(e.status === "failed" || e.status === "cancelled") && (
                          <button type="button" className="ghost small" disabled={change.isPending} onClick={() => change.mutate({ email: e, retry: true })}>
                            Send again
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="empty no-match" hidden={visible.length > 0}>
                No matches.
              </p>
            </>
          ) : (
            <p className="empty">No emails yet. They appear here when an order is assigned to a factory, an order ships, an order or quote request arrives, an athlete note is added, or a note is added to an order.</p>
          ))}
      </section>
      <p className="muted small hint">
        The app emails the person who gets a factory's emails when an order is assigned to the factory, the person who gets an organization's emails when
        its order ships, and the admins when an order or quote request arrives or an athlete note is added (except the admin
        who did it). A note on an order from its factory emails the admins; one from an admin emails the factory's. Someone who can't sign in gets these without the
        button into the Dashboard, and answers by email. When nobody gets the emails, or they have no email address, the
        email shows as Nobody to email. Failed emails are tried again up to 5 times. The latest 500 emails are shown.
      </p>
    </>
  );
}
