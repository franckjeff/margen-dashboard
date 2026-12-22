import { Link, useParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import {
  BackLink,
  Count,
  Dash,
  Missing,
  loadingState,
} from "../../components/ui";
import { useLabels, useProjects, useTasks } from "../../data/queries";
import { visiblePages } from "../../lib/constants";
import { formatDay } from "../../lib/format";
import { useUiState } from "../../lib/uiState";
import { ProjectBadge } from "../projects/ProjectsPage";
import { dueSoon, byDueDate, isOpenProject } from "../projects/projects";
import { DueDate, TaskProject } from "../tasks/TaskTick";
import { TaskBadge } from "../tasks/TasksPage";
import { personName, taskPath } from "../tasks/tasks";
import { LabelTag, LabelTags } from "./labels";

// One label's page, opened by clicking a label anywhere: the projects and tasks with it, among those the user sees
// (the database decides which: a Designer or factory user sees only their own). Done ones are folded away.
export function LabelPage() {
  const { id } = useParams();
  const { userId, role } = useSignedIn();
  // Athletes don't have the Projects page, so their label pages list tasks only.
  const opensProjects = visiblePages(role).some((p) => p.name === "projects");
  const labels = useLabels();
  const projects = useProjects();
  const tasks = useTasks();
  const [showDone, setShowDone] = useUiState("labelShowDone", false);
  const waiting = loadingState([labels, projects, tasks]);
  if (waiting) return waiting;
  const label = (labels.data ?? []).find((l) => l.id === id);
  if (!label)
    return <Missing back="/projects" backLabel="Projects" what="label" />;

  const has = (links: { label_id: string }[] | undefined) =>
    Boolean(links?.some((l) => l.label_id === label.id));
  const allProjects = byDueDate(
    (projects.data ?? []).filter((p) => has(p.labels)),
  );
  const allTasks = (tasks.data ?? []).filter((t) => has(t.labels));
  const openProjects = allProjects.filter(isOpenProject);
  const openTasks = allTasks.filter((t) => t.status !== "done");
  const doneCount =
    allProjects.length -
    openProjects.length +
    allTasks.length -
    openTasks.length;
  const shownProjects = showDone ? allProjects : openProjects;
  const shownTasks = showDone ? allTasks : openTasks;
  // Private (Admins only) projects in a list of their own, below the shared ones.
  const sharedProjects = shownProjects.filter((p) => !p.admins_only);
  const privateProjects = shownProjects.filter((p) => p.admins_only);
  const projectRows = (projects: typeof shownProjects) =>
    projects.length ? (
      <ul className="task-list">
        {projects.map((p) => (
                <li key={p.id} className="task-row">
                  <span className="task-title-wrap">
                    <Link to={`/projects/${p.id}`} className="task-title">
                      {p.name}
                    </Link>
                    <LabelTags links={p.labels} />
                  </span>
                  <span className="task-meta">
                    {p.status !== "active" && (
                      <ProjectBadge status={p.status} />
                    )}
                    <span className="muted">
                      {p.owner_id === userId ? "You" : (p.owner_name ?? "")}
                    </span>
                    <span className="row-due">
                      {p.due_date ? (
                        <span className={dueSoon(p) ? "due overdue" : "due"}>
                          {formatDay(p.due_date)}
                        </span>
                      ) : (
                        <Dash />
                      )}
                    </span>
                  </span>
                </li>
              ))}
      </ul>
    ) : null;

  return (
    <div className="label-page">
      <BackLink to="/projects">Projects</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>
            Label <LabelTag label={label} />
          </h1>
          <p className="muted">
            Every project and task labelled {label.name} that you can see.
          </p>
        </div>
        {doneCount > 0 && (
          <label className="check">
            <input
              type="checkbox"
              checked={showDone}
              onChange={(e) => setShowDone(e.target.checked)}
            />
            Show done and archived ({doneCount})
          </label>
        )}
      </div>

      <div className="detail-grid stacked titles-outside">
        {opensProjects && (
        <section className="card section">
          <h2>
            Projects <Count n={shownProjects.length} />
          </h2>
          {shownProjects.length ? (
            <>
              {projectRows(sharedProjects)}
              {privateProjects.length > 0 && (
                <>
                  <h3 className="upcoming-sub">
                    Private projects <Count n={privateProjects.length} />
                  </h3>
                  {projectRows(privateProjects)}
                </>
              )}
            </>
          ) : (
            <p className="empty">
              No {showDone ? "" : "active "}projects with this label.
            </p>
          )}
        </section>
        )}

        <section className="card section">
          <h2>
            Tasks <Count n={shownTasks.length} />
          </h2>
          {shownTasks.length ? (
            <ul className="task-list">
              {shownTasks.map((t) => (
                <li
                  key={t.id}
                  className={t.status === "done" ? "task-row done" : "task-row"}
                >
                  <span className="task-title-wrap">
                    <Link to={taskPath(t)} className="task-title">
                      {t.title}
                    </Link>
                    <LabelTags links={t.labels} />
                  </span>
                  <span className="task-meta">
                    <TaskProject task={t} />
                    {t.status !== "todo" && <TaskBadge status={t.status} />}
                    <span className="muted">
                      {t.assignee_id === userId
                        ? "You"
                        : t.assignee
                          ? personName(t.assignee)
                          : (t.assignee_name ?? "Nobody yet")}
                    </span>
                    <span className="row-due">
                      {t.due_date ? <DueDate task={t} /> : <Dash />}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">
              No {showDone ? "" : "open "}tasks with this label.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
