import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Count, loadingState } from "../../components/ui";
import { useMeetings, useTasks, useUsers } from "../../data/queries";
import { dayLabel, timeLabel } from "../availability/Meetings";
import { DoneTick, DueDate, useToggleDone } from "../tasks/TaskTick";
import { personName } from "../tasks/tasks";

// Two of the Dashboard's sections: the signed-in user's next tasks and, for admins, their confirmed meetings.

const SHOWN = 10;

// Their 10 open tasks due soonest (overdue first, those without a due date last), each with a tick to mark it done.
export function UpcomingTasks() {
  const { userId } = useSignedIn();
  const tasks = useTasks();
  const toggle = useToggleDone();
  const waiting = loadingState([tasks]);
  // useTasks already lists them due soonest first.
  const open = (tasks.data ?? []).filter((t) => t.assignee_id === userId && t.status !== "done");

  return (
    <section className="card section upcoming">
      <div className="section-title">
        <h2>
          Upcoming tasks <Count n={open.length} />
        </h2>
        <Link to="/tasks">All tasks</Link>
      </div>
      {waiting ??
        (open.length ? (
          <ul className="task-list">
            {open.slice(0, SHOWN).map((t) => (
              <li key={t.id} className="task-row">
                <DoneTick task={t} toggle={toggle} />
                <Link to={`/tasks/${t.id}`} className="task-title">
                  {t.title}
                </Link>
                <span className="task-meta">
                  {t.order && <span className="muted">{t.order.margen_order_id}</span>}
                  {t.due_date && <DueDate task={t} />}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Nothing to do. Tasks given to you appear here.</p>
        ))}
      {open.length > SHOWN && (
        <p className="muted small upcoming-more">
          <Link to="/tasks">{open.length - SHOWN} more on My tasks</Link>
        </p>
      )}
    </section>
  );
}

// Meetings the admin agreed on with another admin that haven't ended, soonest first.
export function UpcomingMeetings() {
  const { userId } = useSignedIn();
  const meetings = useMeetings();
  const users = useUsers();
  const waiting = loadingState([meetings, users]);
  const confirmed = (meetings.data ?? []).filter((m) => m.status === "accepted");
  const nameOf = (id: string) => {
    const u = users.data?.find((p) => p.id === id);
    return u ? personName(u) : "Someone";
  };

  return (
    <section className="card section upcoming">
      <div className="section-title">
        <h2>
          Upcoming meetings <Count n={confirmed.length} />
        </h2>
        <Link to="/availability">Availability</Link>
      </div>
      {waiting ??
        (confirmed.length ? (
          <ul className="meeting-list">
            {confirmed.slice(0, SHOWN).map((m) => {
              const start = Date.parse(m.starts_at);
              return (
                <li key={m.id} className="meeting-item">
                  <div className="meeting-head">
                    <strong>{m.title}</strong>
                    <span className="muted">With {nameOf(m.proposed_by === userId ? m.proposed_to : m.proposed_by)}</span>
                  </div>
                  <span>
                    {dayLabel(start)}, {timeLabel(start)} – {timeLabel(Date.parse(m.ends_at))}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">No meetings coming up. Find a time that suits you and another admin on Availability.</p>
        ))}
      {confirmed.length > SHOWN && (
        <p className="muted small upcoming-more">
          <Link to="/availability">{confirmed.length - SHOWN} more on Availability</Link>
        </p>
      )}
    </section>
  );
}
