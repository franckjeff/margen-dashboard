import { Suspense, lazy, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Count, Dash, FormButtons, Missing, Optional, Options, QueryGate, StatusSelect, loadingState, Needed } from "../../components/ui";
import { expectRows, saveRow, useDbAction, useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { storeHeldPictures } from "../../lib/pictures";
import { countNotes, useNotesAbout, useOpenOrders, useProjectPeople, useProjects, useTasks, type OrderChoice, type Project, type Task } from "../../data/queries";
import { RecordHistory } from "../../components/RecordHistory";
import { TASK_CREATORS, TASK_ROLE_HEADINGS, TASK_ROLES, TASK_STATUSES, TASK_TONES, visiblePages } from "../../lib/constants";
import { ACCESS_LEVEL_LABELS, accessLevelOf, type Role } from "../../lib/roles";
import { formatDate, formatDateTime, formatDay, plural } from "../../lib/format";
import { DoneTick, DueDate, TaskProject, useToggleDone } from "./TaskTick";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { LabelFilter, LabelPicker, LabelTags, hasLabel, labelIdsFrom, saveLabels } from "../labels/labels";
import { RichText } from "../../components/RichText";
import { NotesSection } from "../notes/NotesSection";
import { isOpenProject, managesProject, projectPersonName } from "../projects/projects";
import { DUE_GROUPS, groupTasks, personName, taskPath } from "./tasks";

// Tasks, Asana style: admins give tasks to each other and to factory, Marketing and Designer users, and Marketing users
// give tasks in the projects they manage. My tasks lists the signed-in user's own, grouped by when they're due or by
// project; admins also have All tasks. Anyone else only sees and works on their own: they change the status and add
// notes, nothing else (the database enforces it).

// Whether this user adds, edits and deletes the task: admins, and the Marketing users managing its project.
function useManagesTask() {
  const { role, userId } = useSignedIn();
  const projects = useProjects();
  return (task: (Pick<Task, "project_id"> & { created_by?: string | null }) | null) => {
    if (role === "admin") return true;
    // Marketing, Designer and Dealer users edit the tasks they created.
    if (task?.created_by && task.created_by === userId && (TASK_CREATORS as readonly string[]).includes(role ?? "")) return true;
    const project = task?.project_id ? projects.data?.find((p) => p.id === task.project_id) : undefined;
    return Boolean(project && managesProject(project, role, userId));
  };
}

// Whether this user can tick the task off: admins, whoever has it, and the Marketing users managing its project.
function useChangesTask() {
  const { userId } = useSignedIn();
  const manages = useManagesTask();
  return (task: Pick<Task, "project_id" | "assignee_id"> & { created_by?: string | null }) => task.assignee_id === userId || manages(task);
}

// The projects this user can put a task in: every active one for admins, those they manage for Marketing users.
function useTaskProjects() {
  const { role, userId } = useSignedIn();
  const projects = useProjects();
  return { ...projects, data: (projects.data ?? []).filter((p) => isOpenProject(p) && managesProject(p, role, userId)) };
}

// The description's formatting toolbar, loaded when the form opens.
const RichTextEditor = lazy(() => import("../../components/RichTextEditor"));

export const TaskBadge = ({ status }: { status: string }) => (
  <span className={`status tone-${TASK_TONES[status]}`}>{TASK_STATUSES[status]}</span>
);

function TaskForm({ task, projectId }: { task?: Task; projectId?: string }) {
  const { role, userId } = useSignedIn();
  const isAdmin = role === "admin";
  const save = useSaveRecord("tasks");
  const { notify } = useNotice();
  const users = useProjectPeople();
  const orders = useOpenOrders();
  const projects = useTaskProjects();
  const allProjects = useProjects();
  // The project chosen in the form: in an Admins only one, the task can only be given to an admin.
  const [chosenProject, setChosenProject] = useState(task ? (task.project_id ?? "") : (projectId ?? ""));
  // Who it's given to: an automation account adds the Automation label.
  const [assignee, setAssignee] = useState(task ? (task.assignee_id ?? "") : userId);
  const adminsOnly = Boolean(allProjects.data?.find((p) => p.id === chosenProject)?.admins_only);
  // A task added from a project's page has no Order field: the project already holds its orders.
  const asksOrder = isAdmin && !(projectId && !task);
  // Factory users' tasks are in their factory's projects; Designer and Dealer users' tasks are in none.
  const needsProject = role === "factory";
  const asksProject = role !== "designer" && role !== "dealer";
  const back = task ? taskPath(task) : projectId ? `/projects/${projectId}` : "/tasks";
  // The project it's in now stays in the list, even if it's done.
  const projectChoices: Pick<Project, "id" | "name">[] = [
    ...(task?.project_id && task.project && !projects.data.some((p) => p.id === task.project_id) ? [{ id: task.project_id, name: task.project.name }] : []),
    ...projects.data,
  ];

  // Admins, factory, Marketing and Designer users with an active account (the database lists them).
  const people = (users.data ?? []).filter((u) => (adminsOnly ? u.role === "admin" : (TASK_ROLES as readonly string[]).includes(u.role)));
  const label = (u: (typeof people)[number]) =>
    `${projectPersonName(u)}${u.id === userId ? " (you)" : ""} · ${u.role === "factory" ? (u.factory_name ?? "Factory") : ACCESS_LEVEL_LABELS[accessLevelOf({ role: u.role as Role, automation: u.automation })]}`;
  // Whoever has it now stays in the list, even if their account was disabled since.
  const gone = task?.assignee_id && !users.isPending && !(users.data ?? []).some((u) => u.id === task.assignee_id);
  const admins = people.filter((u) => u.role === "admin");
  // The other kinds of account, each under its own heading when it has someone.
  const others = TASK_ROLES.filter((r) => r !== "admin").map((r) => ({ role: r, people: people.filter((u) => u.role === r) }));
  // Orders not shipped, cancelled or archived yet, and the one the task is about, wherever it is now.
  const open = orders.data ?? [];
  const current: OrderChoice[] =
    task?.order_id && task.order && !open.some((o) => o.id === task.order_id) ? [{ id: task.order_id, margen_order_id: task.order.margen_order_id, factory: null }] : [];
  const orderChoices = [...current, ...open];

  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          if (!v.title) return notify("error", "The task needs a title.");
          if (needsProject && !v.project_id) return notify("error", "Choose the project the task is for.");
          const row = {
            title: v.title,
            description: orNull(v.description),
            assignee_id: orNull(v.assignee_id),
            due_date: orNull(v.due_date),
            ...(asksProject ? { project_id: orNull(v.project_id) } : {}),
            ...(asksOrder ? { order_id: orNull(v.order_id) } : {}),
            ...(task ? { status: v.status } : {}),
          };
          save.mutate({
            row,
            id: task?.id,
            label: `"${v.title}"`,
            // Pictures added before the task existed are stored now that it does.
            after: async (savedId) => {
              await saveLabels("task", savedId, labelIdsFrom(v.label_ids));
              const stored = await storeHeldPictures(row.description, { task_id: savedId });
              if (!stored) return;
              await saveRow("tasks", { description: stored.html }, savedId);
              if (stored.failed) notify("error", `${stored.failed === 1 ? "A picture" : `${stored.failed} pictures`} couldn't be stored. Add it again with Edit.`);
            },
          });
        }}
      >
        <label>
          <Needed>Task</Needed>
          <input name="title" required autoFocus autoComplete="off" defaultValue={task?.title} placeholder="What needs doing?" />
        </label>
        <div className="field-row">
          <label>
            Assigned to
            {/* Drawn again once the people have loaded, so it starts on the right one. */}
            <select
              key={`${users.isPending ? "loading" : "ready"}-${adminsOnly}`}
              name="assignee_id"
              defaultValue={task ? (task.assignee_id ?? "") : userId}
              disabled={users.isPending}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Nobody yet</option>
              {gone && <option value={task.assignee_id!}>{task.assignee_name ?? "Current person"} (account disabled)</option>}
              <optgroup label="Admins">
                {admins.map((u) => (
                  <option key={u.id} value={u.id}>
                    {label(u)}
                  </option>
                ))}
              </optgroup>
              {others.map(
                (group) =>
                  group.people.length > 0 && (
                    <optgroup key={group.role} label={TASK_ROLE_HEADINGS[group.role]}>
                      {group.people.map((u) => (
                        <option key={u.id} value={u.id}>
                          {label(u)}
                        </option>
                      ))}
                    </optgroup>
                  ),
              )}
            </select>
          </label>
          <label>
            <Optional>Due date</Optional>
            <input type="date" name="due_date" defaultValue={task?.due_date ?? ""} />
          </label>
        </div>
        <div className="field-row">
          {asksProject && (
          <label>
            {needsProject ? "Project" : <Optional>Project</Optional>}
            <select
              key={projects.isPending ? "loading" : "ready"}
              name="project_id"
              defaultValue={task ? (task.project_id ?? "") : (projectId ?? "")}
              disabled={projects.isPending}
              required={needsProject}
              onChange={(e) => setChosenProject(e.target.value)}
            >
              <option value="">{needsProject ? "Choose a project" : "Not in a project"}</option>
              {projectChoices.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          )}
          {asksOrder && (
            <label>
              <Optional>Order</Optional>
              <select key={orders.isPending ? "loading" : "ready"} name="order_id" defaultValue={task?.order_id ?? ""} disabled={orders.isPending}>
                <option value="">Not about an order</option>
                {orderChoices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.margen_order_id}
                    {o.factory ? ` · ${o.factory.name}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="field-row">
          {task && (
            <label>
              Status
              <select name="status" defaultValue={task.status}>
                <Options labels={TASK_STATUSES} />
              </select>
            </label>
          )}
        </div>
        <LabelPicker initial={task?.labels} role={role} automation={users.isPending ? undefined : Boolean((users.data ?? []).find((u) => u.id === assignee)?.automation)} />
        <Suspense fallback={<p className="muted small">Loading the description…</p>}>
          <RichTextEditor
            name="description"
            label={<Optional>Description</Optional>}
            initial={task?.description}
            placeholder="Details, links, what done looks like…"
            pictures={task ? { task_id: task.id } : undefined}
          />
        </Suspense>
        {adminsOnly && <p className="muted small">The project is Admins only: its tasks can only be given to admins.</p>}
        <p className="muted small">The person you give it to gets an email, unless it's you.</p>
        <FormButtons label={task ? "Save changes" : "Add task"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding a task happens in a window over the list (#/tasks/new), or over a project's page (#/tasks/new?project=<id>,
// where the project is chosen already); it opens the new one's page.
function AddTask() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const projectId = params.get("project") ?? undefined;
  return (
    <Dialog title="Add task" onClose={() => navigate(projectId ? `/projects/${projectId}` : "/tasks")}>
      <TaskForm projectId={projectId} />
    </Dialog>
  );
}

// Admins, Marketing, Designer and Dealer users add tasks anywhere they may; factory users in their factory's projects.
function useAddsTasks() {
  const { role } = useSignedIn();
  const projects = useTaskProjects();
  return (TASK_CREATORS as readonly string[]).includes(role ?? "") || (role === "factory" && projects.data.length > 0);
}

export function TasksPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const tasks = useTasks();
  const projects = useProjects();
  const manages = useManagesTask();
  const addsTasks = useAddsTasks();

  if (id && id !== "new") {
    return (
      <QueryGate queries={[tasks, projects]}>
        {() => {
          // #/tasks/42 by its number; an old #/tasks/<id> link moves to that.
          const byNumber = /^\d+$/.test(id);
          const task = tasks.data!.find((t) => (byNumber ? String(t.number) === id : t.id === id));
          if (!task) return <Missing back="/tasks" backLabel="Tasks" what="task" />;
          if (!byNumber) return <Navigate to={`${taskPath(task)}${editing ? "/edit" : ""}`} replace />;
          return <TaskPage task={task} editing={editing && manages(task)} />;
        }}
      </QueryGate>
    );
  }
  return (
    <>
      {id === "new" && addsTasks && <AddTask />}
      <TaskLists />
    </>
  );
}

// The project filter's choice for tasks in no project.
const NONE = "none";

// The filters every Tasks view shares (status, project, label, and on All tasks and Given by me the owner),
// remembered while switching between All tasks, My tasks and Given by me.
function useTaskFilters(tasks: Task[]) {
  const [status, setStatus] = useUiState("tasksStatusFilter", "open");
  const [project, setProject] = useUiState("tasksProjectFilter", "");
  const [label, setLabel] = useUiState("tasksLabelFilter", "");
  const [owner, setOwner] = useUiState("tasksOwnerFilter", "");
  // Everyone who has tasks, A to Z; a choice nobody has tasks for any more goes back to all.
  const owners = [...new Map(tasks.filter((t) => t.assignee_id).map((t) => [t.assignee_id as string, personName(t.assignee)])).entries()].sort(([, a], [, b]) => a.localeCompare(b));
  const ownerNow = owners.some(([id]) => id === owner) ? owner : "";
  // The projects tasks are in, A to Z; a choice no task has any more (its project deleted, say) goes back to all.
  const projects = [...new Map(tasks.filter((t) => t.project_id && t.project).map((t) => [t.project_id as string, t.project!.name])).entries()].sort(([, a], [, b]) => a.localeCompare(b));
  const projectNow = project === NONE || projects.some(([id]) => id === project) ? project : "";
  // Status, project and label, and the owner where the view shows it (My tasks is all the user's own).
  const passes = (t: Task, byOwner = true) =>
    (status === "" || (status === "open" ? t.status !== "done" : t.status === status)) &&
    (projectNow === "" || (projectNow === NONE ? !t.project_id : t.project_id === projectNow)) &&
    hasLabel(t.labels, label) &&
    (!byOwner || ownerNow === "" || t.assignee_id === ownerNow);
  const controls = (
    <>
      <select className="filter" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="open">Not done</option>
        <Options labels={TASK_STATUSES} />
        <option value="">All statuses</option>
      </select>
      <select className="filter" aria-label="Filter by project" value={projectNow} onChange={(e) => setProject(e.target.value)}>
        <option value="">All projects</option>
        {projects.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
        <option value={NONE}>No project</option>
      </select>
      <LabelFilter value={label} onChange={setLabel} />
    </>
  );
  const ownerFilter = (
    <select className="filter" aria-label="Filter by owner" value={ownerNow} onChange={(e) => setOwner(e.target.value)}>
      <option value="">All owners</option>
      {owners.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
  return { passes, controls, ownerFilter };
}

type View = "mine" | "given" | "all";
const VIEWS: Record<View, string> = { all: "All tasks", mine: "My tasks", given: "Given by me" };

// Tasks opens on All tasks: every task the user can see, in one table with filters. My tasks (theirs, grouped by when
// they're due) and, for those who give tasks, Given by me are the other views.
function TaskLists() {
  const { role } = useSignedIn();
  const [chosen, setView] = useUiState<View>("tasksView", "all");
  // Designer and Dealer users also see the tasks they gave, like admins and Marketing users.
  const views = (Object.keys(VIEWS) as View[]).filter((v) => v !== "given" || (TASK_CREATORS as readonly string[]).includes(role ?? ""));
  const view = views.includes(chosen) ? chosen : "all";
  // A list rather than buttons, so the filters fit on one line.
  const switcher = (
    <select className="filter" aria-label="Show" value={view} onChange={(e) => setView(e.target.value as View)}>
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
  const people = [...new Map(open.map((t) => [t.assignee_id ?? "", t.assignee_id ? personName(t.assignee) : "Nobody yet"])).entries()].sort(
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
        {t.order && <span className="muted">{t.order.margen_order_id}</span>}
        {t.status === "done" && <span className="muted">{personName(t.assignee)}</span>}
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
        {t.order && <span className="muted">{t.order.margen_order_id}</span>}
        {t.created_by !== userId && t.created_by_name && <span className="muted">from {t.created_by_name}</span>}
        {t.due_date && <DueDate task={t} />}
      </span>
    </li>
  );
}

// The Completed heading, which folds the done tasks away.
function CompletedHeading({ n, folded, toggle }: { n: number; folded: boolean; toggle: () => void }) {
  return (
    <h2>
      <button type="button" className="link-button" aria-expanded={!folded} onClick={toggle}>
        {DUE_GROUPS.done} <Count n={n} />
      </button>
    </h2>
  );
}

// The signed-in user's tasks, grouped by when they're due, or by project. Completed ones are folded away.
function MyTasks({ switcher }: { switcher: ReactNode }) {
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
          assignee: personName(t.assignee),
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
            <td>{t.assignee ? personName(t.assignee) : <Dash />}</td>
            <td>
              <TaskBadge status={t.status} />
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

// Copies the task's short link (…/#/tasks/42), to paste in a message. Only people who can see the task open it.
function CopyTaskLink({ task }: { task: Task }) {
  const { notify } = useNotice();
  const link = `${window.location.origin}${window.location.pathname}#${taskPath(task)}`;
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(link).then(
          () => notify("success", `Copied the link to task #${task.number}.`),
          () => notify("error", `Couldn't copy the link. It's ${link}`),
        )
      }
    >
      Copy link
    </button>
  );
}

// One task: what it is, who it's for, and its notes. Admins and the Marketing users managing its project edit and
// delete it; the person it's for changes its status.
// Whether the signed-in user has the Projects page (Athletes don't: they see a project's name, not a link).
function useOpensProjects() {
  const { role } = useSignedIn();
  return visiblePages(role).some((p) => p.name === "projects");
}

function TaskPage({ task, editing }: { task: Task; editing: boolean }) {
  const opensProjects = useOpensProjects();
  const navigate = useNavigate();
  const ask = useConfirm();
  const { userId } = useSignedIn();
  const isAdmin = useManagesTask()(task);
  const remove = useDeleteRecord("tasks");
  const toggle = useToggleDone();
  const notes = useNotesAbout("task_id", task.id);
  const noteCount = notes.data?.length ?? 0;
  const label = `"${task.title}"`;
  const setStatus = useDbAction({
    tables: ["tasks"],
    run: async (status: string) =>
      expectRows(
        unwrap(await supabase.from("tasks").update({ status }).eq("id", task.id).select("id")),
        `${label} wasn't changed. You may not have permission.`,
      ),
    success: (status) => `${label} is now ${TASK_STATUSES[status]}.`,
    failure: () => `Couldn't change ${label}`,
  });

  const detail = (term: string, value: ReactNode) => (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
  const assignee = task.assignee_id === userId ? "You" : task.assignee ? personName(task.assignee) : (task.assignee_name ?? "Nobody yet");

  return (
    <>
      {/* Back to the project it's in, where it was most likely added from; otherwise My tasks. */}
      {task.project_id && task.project && opensProjects ? (
        <BackLink to={`/projects/${task.project_id}`}>{task.project.name}</BackLink>
      ) : (
        <BackLink to="/tasks">Tasks</BackLink>
      )}
      <div className="page-head">
        <div className="title-block">
          <h1>
            <span className="muted">#{task.number}</span> {task.title} <TaskBadge status={task.status} />
          </h1>
          <LabelTags links={task.labels} />
          <p className="muted">
            {[`For ${assignee === "You" ? "you" : assignee}`, task.due_date && `due ${formatDay(task.due_date)}`].filter(Boolean).join(", ")}
          </p>
        </div>
        <CopyTaskLink task={task} />
        <button type="button" className="primary step-button" disabled={toggle.isPending} onClick={() => toggle.mutate(task)}>
          {task.status === "done" ? "Reopen" : "Mark done"}
        </button>
        <StatusSelect name="Task status" value={task.status} labels={TASK_STATUSES} disabled={setStatus.isPending} onChange={(v) => setStatus.mutate(v)} />
        {isAdmin && (
          <>
            <button
              type="button"
              className="danger"
              disabled={remove.isPending}
              onClick={async () =>
                (await ask(deleteMessage(label, [noteCount > 0 && `Its ${plural(noteCount, "note")} will be deleted too.`]))) &&
                remove.mutate({ id: task.id, label })
              }
            >
              Delete
            </button>
          </>
        )}
      </div>
      <div className="detail-grid stacked titles-outside">
        <section className="card section half">
          {/* Edit sits on the section it changes and opens a window over the page. */}
          <div className="section-head">
            <h2>Task details</h2>
            {isAdmin && (
              <Link to={`${taskPath(task)}/edit`} className="button small">
                Edit
              </Link>
            )}
          </div>
          <dl className="details across">
            {detail("Assigned to", assignee)}
            {detail("Due", <DueDate task={task} />)}
            {detail(
              "Project",
              task.project && task.project_id ? opensProjects ? <Link to={`/projects/${task.project_id}`}>{task.project.name}</Link> : task.project.name : <Dash />,
            )}
            {detail(
              "Order",
              task.order && task.order_id ? <Link to={`/customs/${task.order_id}`}>{task.order.margen_order_id}</Link> : <Dash />,
            )}
            {detail("Created by", task.created_by === userId ? "You" : (task.created_by_name ?? <Dash />))}
            {detail("Created", formatDate(task.created_at))}
            {task.completed_at && detail("Completed", formatDateTime(task.completed_at))}
          </dl>
        </section>
        {/* The description in a section of its own; its Edit opens the same window as the details'. */}
        <section className="card section half">
          <div className="section-head">
            <h2>Description</h2>
            {isAdmin && (
              <Link to={`${taskPath(task)}/edit`} className="button small">
                Edit
              </Link>
            )}
          </div>
          {task.description ? <RichText value={task.description} /> : <Dash />}
        </section>
        <section className="card section">
          <NotesSection subject={{ task_id: task.id }} placeholder="Add a note: an update, a question, what's left to do…" />
        </section>
        <section className="card section">
          <RecordHistory column="task_id" id={task.id} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit task" onClose={() => navigate(taskPath(task))}>
          <TaskForm task={task} />
        </Dialog>
      )}
    </>
  );
}
