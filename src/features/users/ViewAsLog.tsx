import { useQuery } from "@tanstack/react-query";
import { Count, OrDash, loadingState } from "../../components/ui";
import { formatDateTime } from "../../lib/format";
import { ROLE_LABELS, type Role } from "../../lib/roles";
import { supabase, unwrap } from "../../lib/supabase";

// Who viewed the app as whom (View as on each user), newest first.
export function ViewAsLog() {
  const log = useQuery({
    queryKey: ["view_as_sessions"],
    queryFn: async () =>
      unwrap(
        await supabase
          .from("view_as_sessions")
          .select("id, viewer_name, target_name, target_role, started_at, expires_at, stopped_at")
          .order("started_at", { ascending: false })
          .limit(20),
      ),
  });
  const rows = log.data ?? [];
  const ended = (r: (typeof rows)[number]) => {
    const at = r.stopped_at && r.stopped_at < r.expires_at ? r.stopped_at : r.expires_at;
    return at <= new Date().toISOString() ? formatDateTime(at) : "Still open";
  };
  return (
    <section className="card section">
      <h2>
        View as log <Count n={rows.length} />
      </h2>
      <p className="muted small">
        <strong>View as</strong>, under a user&apos;s status, opens the Dashboard in a new tab as they see it, read only, for up
        to 30 minutes. Nothing can be changed, and they aren&apos;t told. Each view is listed here.
      </p>
      {loadingState([log]) ??
        (rows.length ? (
          <table className="static">
            <thead>
              <tr>
                <th>Started</th>
                <th>Admin</th>
                <th>Viewed as</th>
                <th>Ended</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{formatDateTime(r.started_at)}</td>
                  <td>
                    <OrDash>{r.viewer_name}</OrDash>
                  </td>
                  <td>
                    <OrDash>{r.target_name}</OrDash>
                    {r.target_role && <span className="muted small"> ({ROLE_LABELS[r.target_role as Role] ?? r.target_role})</span>}
                  </td>
                  <td>{ended(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty">Nobody has used View as yet.</p>
        ))}
    </section>
  );
}
