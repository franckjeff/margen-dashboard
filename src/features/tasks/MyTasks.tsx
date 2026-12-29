import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Count, loadingState } from "../../components/ui";
import { type Task, useTasks } from "../../data/queries";
import { useUiState } from "../../lib/uiState";
import { LabelTags } from "../labels/labels";
import { DesignBadge, TaskBadge } from "./TaskBadge";
import { DoneTick, DueDate, TaskProject, useToggleDone } from "./TaskTick";
import { useTaskFilters } from "./taskFilters";
import { useAddsTasks, useOpensProjects } from "./taskRights";
import { DUE_GROUPS, groupTasks, taskPath } from "./tasks";

type Arrange = "due" | "projects";

// One of the user's own tasks in My tasks, with its project unless the list is by project already.
function TaskRow({ task: t }: { task: Task }) {
  const { userId } = useSignedIn();
  const toggle = useToggleDone();
  return (
    <li className={t.status === "done" ? "task-row done" : "task-row"}>
      <DoneTick task={t} toggle={toggle} />
      <Link to={taskPath(t)} className="task-title">
        {t.title}
      </Link>
      <span className="task-meta">
        <TaskProject task={t} />
        <LabelTags links={t.labels} />
        {t.status === "in_progress" && <TaskBadge status={t.status} />}
        <DesignBadge task={t} />
        {t.order && <span className="muted">{t.order.margen_order_id}</span>}
        {t.created_by !== userId && t.created_by_name && <span className="muted">from {t.created_by_name}</span>}
        {t.due_date && <DueDate task={t} />}
      </span>
    </li>
  );
}

// The Completed heading, which folds the done tasks away.
export function CompletedHeading({ n, folded, toggle }: { n: number; folded: boolean; toggle: () => void }) {
  return (
    <h2>
      <button type="button" className="link-button" aria-expanded={!folded} onClick={toggle}>
        {DUE_GROUPS.done} <Count n={n} />
      </button>
    </h2>
  );
}

// The signed-in user's tasks, grouped by when they're due, or by project. Completed ones are folded away.
export function MyTasks({ switcher }: { switcher: ReactNode }) {
  const { userId } = useSignedIn();
  const tasks = useTasks();
  const addsTasks = useAddsTasks();
  const [chosen, setArrange] = useUiState<Arrange | "groups">("tasksArrange", "due");
  // "groups" was the arrangement before projects replaced task groups.
  const arrange: Arrange = chosen === "due" ? "due" : "projects";
  const [showDone, setShowDone] = useUiState("tasksShowDone", false);
  const filters = useTaskFilters(tasks.data ?? []);
  const mine = (tasks.data ?? []).filter((t) => t.assignee_id === userId && filters.passes(t, false));
  const open = mine.filter((t) => t.status !== "done").length;
  const waiting = loadingState([tasks]);

  return (
    <>
      <div className="page-head">
        <h1>
          Tasks <Count n={open} />
        </h1>
        {switcher}
        {filters.controls}
        <div className="view-switch" role="group" aria-label="Group by">
          {(["due", "projects"] as const).map((a) => (
            <button key={a} type="button" aria-pressed={arrange === a} onClick={() => setArrange(a)}>
              {a === "due" ? "By due date" : "By project"}
            </button>
          ))}
        </div>
        {addsTasks && (
          <Link to="/tasks/new" className="button primary">
            Add
          </Link>
        )}
      </div>
      {waiting ?? (
        <section className="card section my-tasks">
          {mine.length === 0 && (
            <p className="empty">{addsTasks ? "No tasks for you. Add one, or give one to someone else." : "No tasks for you yet."}</p>
          )}
          {arrange === "projects" ? (
            <ByProject tasks={mine} showDone={showDone} toggleDone={() => setShowDone(!showDone)} />
          ) : (
            groupTasks(mine).map(({ group, tasks: inGroup }) => {
              if (!inGroup.length) return null;
              const folded = group === "done" && !showDone;
              return (
                <div key={group} className={`task-group task-group-${group}`}>
                  {group === "done" ? (
                    <CompletedHeading n={inGroup.length} folded={folded} toggle={() => setShowDone(!showDone)} />
                  ) : (
                    <h2>
                      {DUE_GROUPS[group]} <Count n={inGroup.length} />
                    </h2>
                  )}
                  {!folded && (
                    <ul className="task-list">
                      {inGroup.map((t) => (
                        <TaskRow key={t.id} task={t} />
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
    </>
  );
}

// My tasks by project, A to Z, then the tasks in none; the ones done under Completed, folded away.
function ByProject({ tasks, showDone, toggleDone }: { tasks: Task[]; showDone: boolean; toggleDone: () => void }) {
  const opensProjects = useOpensProjects();
  const open = tasks.filter((t) => t.status !== "done");
  const done = tasks.filter((t) => t.status === "done");
  const projects = [...new Map(open.filter((t) => t.project_id && t.project).map((t) => [t.project_id!, t.project!.name])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const loose = open.filter((t) => !t.project_id);
  const row = (t: Task) => <TaskRow key={t.id} task={t} />;

  return (
    <>
      {projects.map(([id, name]) => {
        const inProject = open.filter((t) => t.project_id === id);
        return (
          <div key={id} className="task-group task-group-mine">
            <h2>
              {opensProjects ? <Link to={`/projects/${id}`}>{name}</Link> : name} <Count n={inProject.length} />
            </h2>
            <ul className="task-list">{inProject.map(row)}</ul>
          </div>
        );
      })}
      {loose.length > 0 && (
        <div className="task-group task-group-ungrouped">
          <h2>
            {projects.length ? "No project" : "Your tasks"} <Count n={loose.length} />
          </h2>
          <ul className="task-list">{loose.map(row)}</ul>
        </div>
      )}
      {done.length > 0 && (
        <div className="task-group task-group-done">
          <CompletedHeading n={done.length} folded={!showDone} toggle={toggleDone} />
          {showDone && <ul className="task-list">{done.map(row)}</ul>}
        </div>
      )}
    </>
  );
}
