import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Count, loadingState } from "../../components/ui";
import { useMeetingPeople, useMeetings, useProjects, useTasks, type Project } from "../../data/queries";
import { formatDay } from "../../lib/format";
import { dueSoon, isOpenProject, managesProject } from "../projects/projects";
import { dayLabel, myAnswer, namesList, timeLabel } from "../availability/Meetings";
import { MEETING_KINDS } from "../../lib/constants";
import { DoneTick, DueDate, TaskProject, useToggleDone } from "../tasks/TaskTick";
import { openMyTasks, personName, taskPath } from "../tasks/tasks";
import { LabelTags } from "../labels/labels";

// Three of the Dashboard's sections: the signed-in user's next tasks, their projects (admins and Marketing users) and,
// for admins, their confirmed meetings.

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
        <Link to="/tasks" onClick={openMyTasks}>
          My tasks
        </Link>
      </div>
      {waiting ??
        (open.length ? (
          <ul className="task-list">
            {open.slice(0, SHOWN).map((t) => (
              <li key={t.id} className="task-row">
                <DoneTick task={t} toggle={toggle} />
                <span className="task-title-wrap">
                  <Link to={taskPath(t)} className="task-title">
                    {t.title}
                  </Link>
                  <LabelTags links={t.labels} />
                </span>
                <span className="task-meta">
                  <TaskProject task={t} />
                  {t.order && <span className="muted">{t.order.margen_order_id}</span>}
                  <span className="row-due">{t.due_date && <DueDate task={t} />}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">Nothing to do. Tasks given to you appear here.</p>
        ))}
      {open.length > SHOWN && (
        <p className="muted small upcoming-more">
          <Link to="/tasks" onClick={openMyTasks}>
            {open.length - SHOWN} more on Tasks
          </Link>
        </p>
      )}
    </section>
  );
}

// My projects: the active ones the user owns or helps manage, due soonest first. Projects due soon: the other active
// projects they see that are due within 3 days or late (for admins, everyone's).
export function UpcomingProjects() {
  const { role, userId } = useSignedIn();
  const projects = useProjects();
  const tasks = useTasks();
  const waiting = loadingState([projects, tasks]);
  const active = (projects.data ?? [])
    .filter(isOpenProject)
    .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.name.localeCompare(b.name));
  // Admins manage every project: theirs are the ones they own or are a Delegate Admin of.
  const mineAll = active.filter((p) =>
    role === "admin" ? p.owner_id === userId || p.delegates.some((d) => d.user_id === userId) : managesProject(p, role, userId),
  );
  const othersAll = active.filter((p) => !mineAll.includes(p) && dueSoon(p));
  // Private (Admins only) projects, theirs or due soon, in a list of their own below. Only admins ever have any.
  const mine = mineAll.filter((p) => !p.admins_only);
  const others = othersAll.filter((p) => !p.admins_only);
  const privateOnes = [...mineAll, ...othersAll].filter((p) => p.admins_only);
  const openTasks = (id: string) => (tasks.data ?? []).filter((t) => t.project_id === id && t.status !== "done").length;
  const row = (p: Project) => (
    <li key={p.id} className="task-row">
      <span className="task-title-wrap">
        <Link to={`/projects/${p.id}`} className="task-title">
          {p.name}
        </Link>
        <LabelTags links={p.labels} />
      </span>
      <span className="task-meta">
        <span className="muted row-count">
          {openTasks(p.id)} open {openTasks(p.id) === 1 ? "task" : "tasks"}
        </span>
        <span className="row-due">{p.due_date && <span className={dueSoon(p) ? "due overdue" : "due"}>{formatDay(p.due_date)}</span>}</span>
      </span>
    </li>
  );

  return (
    <section className="card section upcoming">
      <div className="section-title">
        <h2>
          My projects <Count n={mine.length} />
        </h2>
        <Link to="/projects">All projects</Link>
      </div>
      {waiting ?? (
        <>
          {mine.length ? (
            <ul className="task-list">{mine.map(row)}</ul>
          ) : (
            !privateOnes.length && <p className="empty">No active projects of yours.</p>
          )}
          {others.length > 0 && (
            <>
              <h3 className="upcoming-sub">
                Projects due soon <Count n={others.length} />
              </h3>
              <ul className="task-list">{others.map(row)}</ul>
            </>
          )}
          {privateOnes.length > 0 && (
            <>
              <h3 className="upcoming-sub">
                Private projects <Count n={privateOnes.length} />
              </h3>
              <ul className="task-list">{privateOnes.map(row)}</ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

// Meetings the signed-in person proposed or is going to, that haven't ended, soonest first.
export function UpcomingMeetings() {
  const { userId } = useSignedIn();
  const meetings = useMeetings();
  const users = useMeetingPeople();
  const waiting = loadingState([meetings, users]);
  const confirmed = (meetings.data ?? []).filter((m) => m.status === "on" && (m.proposed_by === userId || myAnswer(m, userId) === "accepted"));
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
                    <span className="muted">
                      {MEETING_KINDS[m.kind] ?? m.kind} with{" "}
                      {namesList([m.proposed_by, ...m.people.map((p) => p.user_id)].filter((id) => id !== userId).map(nameOf))}
                    </span>
                  </div>
                  <span>
                    {dayLabel(start)}, {timeLabel(start)} – {timeLabel(Date.parse(m.ends_at))}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">No meetings coming up. Find a time that suits you and someone else on Availability.</p>
        ))}
      {confirmed.length > SHOWN && (
        <p className="muted small upcoming-more">
          <Link to="/availability">{confirmed.length - SHOWN} more on Availability</Link>
        </p>
      )}
    </section>
  );
}
