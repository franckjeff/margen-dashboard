import { useSignedIn } from "../../auth/AuthProvider";
import { Link } from "react-router";
import { useConfirm } from "../../components/Confirm";
import { ListPage, SortHeader } from "../../components/ListPage";
import { loadingState } from "../../components/ui";
import { useDeleteRecords } from "../../data/mutations";
import { type Task, countNotes, useTasks } from "../../data/queries";
import { TASK_CREATORS, TASK_STATUSES } from "../../lib/constants";
import { formatDate, plural } from "../../lib/format";
import { deleteManyMessage } from "../../lib/forms";
import { useUiState } from "../../lib/uiState";
import { LabelTags } from "../labels/labels";
import { MyTasks } from "./MyTasks";
import { DesignBadge, TaskBadge } from "./TaskBadge";
import { CompletedGroup, TaskGroup, TaskRow, TasksHead, type Views } from "./TaskRows";
import { DoneTick, DueWithDays, useToggleDone } from "./TaskTick";
import { useTaskFilters } from "./taskFilters";
import { useChangesTask } from "./taskRights";
import { TASKS_VIEW, type TasksView, ownerName, taskPath } from "./tasks";

// Tasks opens on My tasks: the user's own, grouped by when they're due. All tasks (every task they can see, in one table
// with filters) and, for those who give tasks, Given by me are the other tabs. The one chosen stays while they open
// tasks and come back; the menu always starts on My tasks (openMyTasks).
export function TaskLists() {
  const { role } = useSignedIn();
  const [chosen, setView] = useUiState<TasksView>(TASKS_VIEW, "mine");
  // Designer and Dealer users also see the tasks they gave, like admins and Marketing users.
  const gives = (TASK_CREATORS as readonly string[]).includes(role ?? "");
  const all: TasksView[] = gives ? ["mine", "all", "given"] : ["mine", "all"];
  const views: Views = { view: all.includes(chosen) ? chosen : "mine", views: all, setView };
  const View = { mine: MyTasks, all: AllTasks, given: GivenTasks }[views.view];
  return (
    <div className="record-page tasks-page">
      <View views={views} />
    </div>
  );
}

// The tasks the signed-in admin gave to someone else, by who has them; the ones done folded away under Completed.
function GivenTasks({ views }: { views: Views }) {
  const { userId } = useSignedIn();
  const tasks = useTasks();
  const [showDone, setShowDone] = useUiState("tasksGivenShowDone", false);
  const filters = useTaskFilters(tasks.data ?? []);
  const every = (tasks.data ?? []).filter((t) => t.created_by === userId && t.assignee_id !== userId);
  const given = every.filter((t) => filters.passes(t));
  const open = given.filter((t) => t.status !== "done");
  const waiting = loadingState([tasks]);
  // One section per person, A to Z, then the tasks given to nobody yet.
  const people = [...new Map(open.map((t) => [t.assignee_id ?? "", ownerName(t) ?? "Nobody yet"])).entries()].sort(
    ([a, x], [b, y]) => (a === "" ? 1 : b === "" ? -1 : x.localeCompare(y)),
  );
  const row = (t: Task) => <TaskRow key={t.id} task={t} />;

  return (
    <>
      <TasksHead
        views={views}
        about={waiting ? "The tasks you gave to others" : `${plural(every.filter((t) => t.status !== "done").length, "task")} you gave to others, not done yet`}
        tools={
          <>
            {filters.controls}
            {filters.ownerFilter}
          </>
        }
      />
      {waiting ?? (
        <div className="my-tasks">
          {given.length === 0 && <p className="card empty">{every.length ? "None of the tasks you gave match these filters." : "You haven't given anyone a task yet."}</p>}
          {people.map(([id, name]) => (
            <TaskGroup key={id || "nobody"} name="person" title={name} tasks={open.filter((t) => (t.assignee_id ?? "") === id)} row={row} />
          ))}
          <CompletedGroup
            tasks={given.filter((t) => t.status === "done")}
            shown={showDone}
            toggle={() => setShowDone(!showDone)}
            row={(t) => <TaskRow key={t.id} task={t} owner />}
          />
        </div>
      )}
    </>
  );
}

// Who has a task, with their initial.
const Owner = ({ name }: { name: string | null }) =>
  name ? (
    <span className="owner">
      <span className="owner-initial" aria-hidden="true">
        {name[0].toUpperCase()}
      </span>
      {name}
    </span>
  ) : (
    <span className="muted">Nobody yet</span>
  );

// Every task, for admins: the usual list, with ticks to delete, sorting and a filter by status.
function AllTasks({ views }: { views: Views }) {
  const ask = useConfirm();
  const { role } = useSignedIn();
  const tasks = useTasks();
  const toggle = useToggleDone();
  const changes = useChangesTask();
  const removeMany = useDeleteRecords("tasks", "tasks");
  const all = tasks.data ?? [];
  const filters = useTaskFilters(all);
  const shown = filters.passes;
  const loading = loadingState([tasks]);

  return (
    <ListPage
      title="Tasks"
      top={<TasksHead views={views} about={loading ? "Everyone's tasks you can see" : `${plural(all.filter((t) => shown(t)).length, "task")}, among everyone's you can see`} />}
      noSearch
      placeholder="Search tasks"
      sortKey="All tasks"
      empty="No tasks yet."
      loading={loading}
      filters={
        <>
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
          <th>Label</th>
          <SortHeader column="assignee">Assigned to</SortHeader>
          <SortHeader column="status">Status</SortHeader>
          <SortHeader column="due">Due</SortHeader>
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
              </Link>
              <span className="muted small">{t.project?.name ?? "No project"}</span>
            </td>
            <td className="wrap-cell">
              <LabelTags links={t.labels} />
            </td>
            <td>
              <Owner name={ownerName(t)} />
            </td>
            <td>{t.status !== "done" && (t.design?.state === "in_review" || t.design?.state === "changes_requested") ? <DesignBadge task={t} /> : <TaskBadge status={t.status} />}</td>
            <td>
              <DueWithDays task={t} />
            </td>
            <td className="hide-sm hide-lg nowrap">{formatDate(t.created_at)}</td>
          </>
        ),
      }))}
    />
  );
}
