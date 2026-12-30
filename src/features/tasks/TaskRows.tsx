import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Count } from "../../components/ui";
import type { Task } from "../../data/queries";
import { LabelTags } from "../labels/labels";
import { DesignBadge, TaskBadge } from "./TaskBadge";
import { DoneTick, DueWithDays, useToggleDone } from "./TaskTick";
import { useAddsTasks } from "./taskRights";
import { DUE_GROUPS, type TasksView, ownerName, taskPath } from "./tasks";

// What My tasks and Given by me are made of: the heading with its tabs, and groups of tasks, each in its own card.

const VIEWS: Record<TasksView, string> = { mine: "My tasks", all: "All tasks", given: "Given by me" };
export type Views = { view: TasksView; views: TasksView[]; setView: (view: TasksView) => void };

// The title, a line on what the view holds, Add task, and the tabs; tools are the view's filters, on their own line.
export function TasksHead({ views: { view, views, setView }, about, tools }: { views: Views; about: ReactNode; tools?: ReactNode }) {
  const adds = useAddsTasks();
  return (
    <>
      <div className="page-head">
        <div className="title-block">
          <h1>Tasks</h1>
          {about && <p className="muted">{about}</p>}
        </div>
        {adds && (
          <Link to="/tasks/new" className="button primary step-button">
            Add task
          </Link>
        )}
      </div>
      <div className="view-tabs" role="group" aria-label="Show">
        {views.map((v) => (
          <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>
            {VIEWS[v]}
          </button>
        ))}
      </div>
      {tools && <div className="list-tools">{tools}</div>}
    </>
  );
}

// One task: its project, order and who it's from under its title, where it stands, and when it's due.
export function TaskRow({ task: t, project = true, owner = false }: { task: Task; project?: boolean; owner?: boolean }) {
  const { userId } = useSignedIn();
  const toggle = useToggleDone();
  const about = [
    project && (t.project?.name ?? "No project"),
    t.order && `order ${t.order.margen_order_id}`,
    t.created_by !== userId && t.created_by_name && `from ${t.created_by_name}`,
    owner && `for ${ownerName(t) ?? "nobody yet"}`,
  ].filter(Boolean);
  const inReviewOrBack = t.design?.state === "in_review" || t.design?.state === "changes_requested";
  return (
    <li className={t.status === "done" ? "task-row done" : "task-row"}>
      <DoneTick task={t} toggle={toggle} />
      <div className="task-about">
        <Link to={taskPath(t)} className="task-title">
          {t.title}
        </Link>
        {about.length > 0 && <span className="muted small">{about.join(", ")}</span>}
      </div>
      <span className="task-meta">
        {t.status !== "done" && inReviewOrBack ? <DesignBadge task={t} /> : t.status === "in_progress" && <TaskBadge status={t.status} />}
        <LabelTags links={t.labels} />
      </span>
      <DueWithDays task={t} />
    </li>
  );
}

// A long group shows its first tasks, then Show all.
const LONG = 8;
const FIRST = 5;

// A heading with its count, over a card with the group's tasks. shorten: for tasks nobody waits for yet.
export function TaskGroup({ name, title, tasks, row, shorten = false }: { name: string; title: ReactNode; tasks: Task[]; row: (t: Task) => ReactNode; shorten?: boolean }) {
  const [all, setAll] = useState(false);
  const short = shorten && !all && tasks.length > LONG;
  return (
    <div className={`task-group task-group-${name}`}>
      <h2>
        {title} <Count n={tasks.length} />
      </h2>
      <div className="card">
        <ul className="task-list">{(short ? tasks.slice(0, FIRST) : tasks).map(row)}</ul>
        {short && (
          <button type="button" className="link-button show-all" onClick={() => setAll(true)}>
            Show all {tasks.length}
          </button>
        )}
      </div>
    </div>
  );
}

// The tasks done, folded away under their heading.
export function CompletedGroup({ tasks, shown, toggle, row }: { tasks: Task[]; shown: boolean; toggle: () => void; row: (t: Task) => ReactNode }) {
  if (!tasks.length) return null;
  return (
    <div className="task-group task-group-done">
      <h2>
        <button type="button" className="link-button" aria-expanded={shown} onClick={toggle}>
          {DUE_GROUPS.done} <Count n={tasks.length} />
        </button>
      </h2>
      {shown && (
        <div className="card">
          <ul className="task-list">{tasks.map(row)}</ul>
        </div>
      )}
    </div>
  );
}
