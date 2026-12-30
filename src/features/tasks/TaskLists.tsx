import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { ListPage, SortHeader } from "../../components/ListPage";
import { Count, Dash, loadingState } from "../../components/ui";
import { useDeleteRecords } from "../../data/mutations";
import { type Task, countNotes, useTasks } from "../../data/queries";
import { TASK_CREATORS, TASK_STATUSES } from "../../lib/constants";
import { formatDate, plural } from "../../lib/format";
import { deleteManyMessage } from "../../lib/forms";
import { useUiState } from "../../lib/uiState";
import { LabelTags } from "../labels/labels";
import { CompletedHeading, MyTasks } from "./MyTasks";
import { DesignBadge, TaskBadge } from "./TaskBadge";
import { DoneTick, DueDate, TaskProject, useToggleDone } from "./TaskTick";
import { useTaskFilters } from "./taskFilters";
import { useAddsTasks, useChangesTask } from "./taskRights";
import { TASKS_VIEW, type TasksView, ownerName, taskPath } from "./tasks";

const VIEWS: Record<TasksView, string> = { mine: "My tasks", all: "All tasks", given: "Given by me" };

// Tasks opens on My tasks: the user's own, grouped by when they're due. All tasks (every task they can see, in one table
// with filters) and, for those who give tasks, Given by me are the other views. The one chosen stays while they open
// tasks and come back; the menu always starts on My tasks (openMyTasks).
export function TaskLists() {
  const { role } = useSignedIn();
  const [chosen, setView] = useUiState<TasksView>(TASKS_VIEW, "mine");
  // Designer and Dealer users also see the tasks they gave, like admins and Marketing users.
  const views = (Object.keys(VIEWS) as TasksView[]).filter((v) => v !== "given" || (TASK_CREATORS as readonly string[]).includes(role ?? ""));
  const view = views.includes(chosen) ? chosen : "mine";
  // A list rather than buttons, so the filters fit on one line.
  const switcher = (
    <select className="filter" aria-label="Show" value={view} onChange={(e) => setView(e.target.value as TasksView)}>
      {views.map((v) => (
        <option key={v} value={v}>
          {VIEWS[v]}
        </option>
      ))}
    </select>
  );
  if (view === "given") return <GivenTasks switcher={switcher} />;
  return view === "mine" ? <MyTasks switcher={switcher} /> : <AllTasks switcher={switcher} />;
}

// The tasks the signed-in admin gave to someone else, by who has them; the ones done folded away under Completed.
function GivenTasks({ switcher }: { switcher: ReactNode }) {
  const { userId } = useSignedIn();
  const tasks = useTasks();
  const toggle = useToggleDone();
  const [showDone, setShowDone] = useUiState("tasksGivenShowDone", false);
  const filters = useTaskFilters(tasks.data ?? []);
  const given = (tasks.data ?? []).filter((t) => t.created_by === userId && t.assignee_id !== userId && filters.passes(t));
  const open = given.filter((t) => t.status !== "done");
  const done = given.filter((t) => t.status === "done");
  // One section per person, A to Z, then the tasks given to nobody yet.
  const people = [...new Map(open.map((t) => [t.assignee_id ?? "", ownerName(t) ?? "Nobody yet"])).entries()].sort(
    ([a, x], [b, y]) => (a === "" ? 1 : b === "" ? -1 : x.localeCompare(y)),
  );
  const row = (t: Task) => (
    <li key={t.id} className={t.status === "done" ? "task-row done" : "task-row"}>
      <DoneTick task={t} toggle={toggle} />
      <Link to={taskPath(t)} className="task-title">
        {t.title}
      </Link>
      <span className="task-meta">
        <TaskProject task={t} />
        <LabelTags links={t.labels} />
        {t.status !== "todo" && <TaskBadge status={t.status} />}
        <DesignBadge task={t} />
        {t.order && <span className="muted">{t.order.margen_order_id}</span>}
        {t.status === "done" && <span className="muted">{ownerName(t) ?? "Nobody yet"}</span>}
        {t.due_date && <DueDate task={t} />}
      </span>
    </li>
  );

  return (
    <>
      <div className="page-head">
        <h1>
          Tasks <Count n={open.length} />
        </h1>
        {switcher}
        {filters.controls}
        {filters.ownerFilter}
        <Link to="/tasks/new" className="button primary">
          Add
        </Link>
      </div>
      {loadingState([tasks]) ?? (
        <section className="card section my-tasks">
          {given.length === 0 && <p className="empty">You haven&apos;t given anyone a task yet.</p>}
          {people.map(([id, name]) => {
            const theirs = open.filter((t) => (t.assignee_id ?? "") === id);
            return (
              <div key={id || "nobody"} className="task-group">
                <h2>
                  {name} <Count n={theirs.length} />
                </h2>
                <ul className="task-list">{theirs.map(row)}</ul>
              </div>
            );
          })}
          {done.length > 0 && (
            <div className="task-group task-group-done">
              <CompletedHeading n={done.length} folded={!showDone} toggle={() => setShowDone(!showDone)} />
              {showDone && <ul className="task-list">{done.map(row)}</ul>}
            </div>
          )}
        </section>
      )}
    </>
  );
}

// Every task, for admins: the usual list, with ticks to delete, sorting and a filter by status.
function AllTasks({ switcher }: { switcher: ReactNode }) {
  const ask = useConfirm();
  const { role } = useSignedIn();
  const tasks = useTasks();
  const toggle = useToggleDone();
  const changes = useChangesTask();
  const adds = useAddsTasks();
  const removeMany = useDeleteRecords("tasks", "tasks");
  const all = tasks.data ?? [];
  const filters = useTaskFilters(all);
  const shown = filters.passes;

  return (
    <ListPage
      title="Tasks"
      count={all.filter((t) => shown(t)).length}
      noSearch
      newTo={adds ? "/tasks/new" : undefined}
      newLabel="Add"
      placeholder="Search tasks"
      sortKey="All tasks"
      empty="No tasks yet."
      loading={loadingState([tasks])}
      filters={
        <>
          {switcher}
          {filters.controls}
          {filters.ownerFilter}
        </>
      }
      deletion={role !== "admin" ? undefined : {
        nouns: "tasks",
        busy: removeMany.isPending,
        onDelete: async (ids, done) => {
          const picked = all.filter((t) => ids.includes(t.id));
          const noteCount = await countNotes("task_id", ids);
          const message = deleteManyMessage(
            picked.map((t) => t.title),
            "tasks",
            [noteCount > 0 && `${plural(noteCount, "note")} will be deleted too.`],
          );
          if (await ask(message)) removeMany.mutate(picked.map((t) => ({ id: t.id, label: `"${t.title}"` })), { onSettled: done });
        },
      }}
      head={
        <>
          <th className="tick-cell" aria-label="Done" />
          <SortHeader column="title">Task</SortHeader>
          <SortHeader column="project" className="hide-sm">
            Project
          </SortHeader>
          <SortHeader column="assignee">Assigned to</SortHeader>
          <SortHeader column="status">Status</SortHeader>
          <SortHeader column="due">Due date</SortHeader>
          <SortHeader column="created" className="hide-sm hide-lg">
            Created
          </SortHeader>
        </>
      }
      rows={all.map((t) => ({
        key: t.id,
        to: taskPath(t),
        label: t.title,
        filteredOut: !shown(t),
        sort: {
          title: t.title,
          assignee: ownerName(t) ?? "Nobody",
          status: Object.keys(TASK_STATUSES).indexOf(t.status),
          due: t.due_date,
          project: t.project?.name ?? null,
          created: t.created_at,
        },
        cells: (
          <>
            <td className="tick-cell">
              <DoneTick task={t} toggle={toggle} canChange={changes(t)} />
            </td>
            {/* A long title wraps to two lines, then ends with "…"; the whole title shows on hover. */}
            <td className="wrap-cell task-cell">
              <Link to={taskPath(t)} title={t.title} className={t.status === "done" ? "task-title-link task-done-title" : "task-title-link"}>
                {t.title}
              </Link>{" "}
              <LabelTags links={t.labels} />
            </td>
            <td className="hide-sm wrap-cell">{t.project ? t.project.name : <Dash />}</td>
            <td>{ownerName(t) ?? <Dash />}</td>
            <td>
              <TaskBadge status={t.status} /> <DesignBadge task={t} />
            </td>
            <td>
              <DueDate task={t} />
            </td>
            <td className="hide-sm hide-lg nowrap">{formatDate(t.created_at)}</td>
          </>
        ),
      }))}
    />
  );
}
