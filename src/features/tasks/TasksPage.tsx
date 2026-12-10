import { Suspense, lazy, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Count, Dash, FormButtons, Missing, Optional, Options, QueryGate, StatusSelect, loadingState } from "../../components/ui";
import { expectRows, useDbAction, useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { countNotes, useFactories, useNotesAbout, useOpenOrders, useTaskGroups, useTasks, useUsers, type OrderChoice, type Task, type TaskGroup } from "../../data/queries";
import { RecordHistory } from "../../components/RecordHistory";
import { TASK_ROLE_HEADINGS, TASK_ROLES, TASK_STATUSES, TASK_TONES } from "../../lib/constants";
import { ROLE_LABELS, type Role } from "../../lib/roles";
import { formatDate, formatDateTime, formatDay, plural } from "../../lib/format";
import { DoneTick, DueDate, useToggleDone } from "./TaskTick";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { RichText } from "../../components/RichText";
import { NotesSection } from "../notes/NotesSection";
import { AddGroup, GroupActions, GroupSelect, NewTaskGroupField, RenameGroup, groupOfTasks, saveNewTaskGroup } from "./TaskGroups";
import { DUE_GROUPS, groupTasks, personName } from "./tasks";

// Tasks, Asana style: admins give tasks to each other and to factory, Marketing and Designer users. My tasks lists
// the signed-in user's own, grouped by when they're due; admins also have All tasks. Anyone else only sees and works
// on their own: they change the status and add notes, nothing else (the database enforces it).

// The description's formatting toolbar, loaded when the form opens.
const RichTextEditor = lazy(() => import("../../components/RichTextEditor"));

export const TaskBadge = ({ status }: { status: string }) => (
  <span className={`status tone-${TASK_TONES[status]}`}>{TASK_STATUSES[status]}</span>
);

function TaskForm({ task }: { task?: Task }) {
  const { userId } = useSignedIn();
  const save = useSaveRecord("tasks");
  const { notify } = useNotice();
  const users = useUsers();
  const factories = useFactories();
  const orders = useOpenOrders();
  const groups = useTaskGroups();
  const back = task ? `/tasks/${task.id}` : "/tasks";

  // Admins, factory, Marketing and Designer users with an active account; the one it's given to now stays in the list.
  const people = (users.data ?? []).filter(
    (u) => (TASK_ROLES as readonly string[]).includes(u.role) && (!u.disabled_at || u.id === task?.assignee_id),
  );
  const factoryName = (id: string | null) => factories.data?.find((f) => f.id === id)?.name;
  const label = (u: (typeof people)[number]) =>
    `${personName(u)}${u.id === userId ? " (you)" : ""} · ${u.role === "factory" ? (factoryName(u.factory_id) ?? "Factory") : ROLE_LABELS[u.role as Role]}`;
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
          const row = {
            title: v.title,
            description: orNull(v.description),
            assignee_id: orNull(v.assignee_id),
            due_date: orNull(v.due_date),
            order_id: orNull(v.order_id),
            ...(task ? { status: v.status } : {}),
          };
          save.mutate({ row, id: task?.id, label: `"${v.title}"`, after: task ? undefined : (id) => saveNewTaskGroup(userId, id, v) });
        }}
      >
        <label>
          Task
          <input name="title" required autoFocus autoComplete="off" defaultValue={task?.title} placeholder="What needs doing?" />
        </label>
        <div className="field-row">
          <label>
            Assigned to
            {/* Drawn again once the people have loaded, so it starts on the right one. */}
            <select
              key={users.isPending ? "loading" : "ready"}
              name="assignee_id"
              defaultValue={task ? (task.assignee_id ?? "") : userId}
              disabled={users.isPending}
            >
              <option value="">Nobody yet</option>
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
          {task && (
            <label>
              Status
              <select name="status" defaultValue={task.status}>
                <Options labels={TASK_STATUSES} />
              </select>
            </label>
          )}
        </div>
        <Suspense fallback={<p className="muted small">Loading the description…</p>}>
          <RichTextEditor
            name="description"
            label={<Optional>Description</Optional>}
            initial={task?.description}
            placeholder="Details, links, what done looks like…"
            pictures={task ? { task_id: task.id } : undefined}
          />
        </Suspense>
        {!task && <NewTaskGroupField groups={groups.data ?? []} />}
        <p className="muted small">The person you give it to gets an email, unless it's you.</p>
        <FormButtons label={task ? "Save changes" : "Add task"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding a task happens in a window over the list (#/tasks/new); it opens the new one's page.
function AddTask() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add task" onClose={() => navigate("/tasks")}>
      <TaskForm />
    </Dialog>
  );
}

export function TasksPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const tasks = useTasks();
  const { role } = useSignedIn();

  if (id && id !== "new") {
    return (
      <QueryGate queries={[tasks]}>
        {() => {
          const task = tasks.data!.find((t) => t.id === id);
          return task ? <TaskPage task={task} editing={editing && role === "admin"} /> : <Missing back="/tasks" backLabel="My tasks" what="task" />;
        }}
      </QueryGate>
    );
  }
  return (
    <>
      {id === "new" && role === "admin" && <AddTask />}
      <TaskLists />
    </>
  );
}

type View = "mine" | "given" | "all";
const VIEWS: Record<View, string> = { mine: "My tasks", given: "Given by me", all: "All tasks" };

// My tasks and, for admins, the tasks they gave to others, and All tasks.
function TaskLists() {
  const { role } = useSignedIn();
  const [chosen, setView] = useUiState<View>("tasksView", "mine");
  const view = role === "admin" ? chosen : "mine";
  const switcher =
    role === "admin" ? (
      <div className="view-switch" role="group" aria-label="Show">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
            {VIEWS[v]}
          </button>
        ))}
      </div>
    ) : null;
  if (view === "given") return <GivenTasks switcher={switcher} />;
  return view === "mine" ? <MyTasks switcher={switcher} /> : <AllTasks switcher={switcher} />;
}

// The tasks the signed-in admin gave to someone else, by who has them; the ones done folded away under Completed.
function GivenTasks({ switcher }: { switcher: ReactNode }) {
  const { userId } = useSignedIn();
  const tasks = useTasks();
  const toggle = useToggleDone();
  const [showDone, setShowDone] = useUiState("tasksGivenShowDone", false);
  const given = (tasks.data ?? []).filter((t) => t.created_by === userId && t.assignee_id !== userId);
  const open = given.filter((t) => t.status !== "done");
  const done = given.filter((t) => t.status === "done");
  // One section per person, A to Z, then the tasks given to nobody yet.
  const people = [...new Map(open.map((t) => [t.assignee_id ?? "", t.assignee_id ? personName(t.assignee) : "Nobody yet"])).entries()].sort(
    ([a, x], [b, y]) => (a === "" ? 1 : b === "" ? -1 : x.localeCompare(y)),
  );
  const row = (t: Task) => (
    <li key={t.id} className={t.status === "done" ? "task-row done" : "task-row"}>
      <DoneTick task={t} toggle={toggle} />
      <Link to={`/tasks/${t.id}`} className="task-title">
        {t.title}
      </Link>
      <span className="task-meta">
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

type Arrange = "due" | "groups";

// One of the user's own tasks in My tasks; in the My groups view, with the group it's in, to move it.
function TaskRow({ task: t, groups }: { task: Task; groups?: { all: TaskGroup[]; current?: TaskGroup } }) {
  const { userId } = useSignedIn();
  const toggle = useToggleDone();
  return (
    <li className={t.status === "done" ? "task-row done" : "task-row"}>
      <DoneTick task={t} toggle={toggle} />
      <Link to={`/tasks/${t.id}`} className="task-title">
        {t.title}
      </Link>
      <span className="task-meta">
        {t.status === "in_progress" && <TaskBadge status={t.status} />}
        {t.order && <span className="muted">{t.order.margen_order_id}</span>}
        {t.created_by !== userId && t.created_by_name && <span className="muted">from {t.created_by_name}</span>}
        {t.due_date && <DueDate task={t} />}
        {groups && <GroupSelect taskId={t.id} title={t.title} groups={groups.all} current={groups.current} />}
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

// The signed-in user's tasks, grouped by when they're due, or by their own groups. Completed ones are folded away.
function MyTasks({ switcher }: { switcher: ReactNode }) {
  const { role, userId } = useSignedIn();
  const tasks = useTasks();
  const groups = useTaskGroups();
  const [arrange, setArrange] = useUiState<Arrange>("tasksArrange", "due");
  const [showDone, setShowDone] = useUiState("tasksShowDone", false);
  const mine = (tasks.data ?? []).filter((t) => t.assignee_id === userId);
  const open = mine.filter((t) => t.status !== "done").length;
  const waiting = loadingState(arrange === "groups" ? [tasks, groups] : [tasks]);

  return (
    <>
      <div className="page-head">
        <h1>
          Tasks <Count n={open} />
        </h1>
        {switcher}
        <div className="view-switch" role="group" aria-label="Group by">
          {(["due", "groups"] as const).map((a) => (
            <button key={a} type="button" aria-pressed={arrange === a} onClick={() => setArrange(a)}>
              {a === "due" ? "Due date" : "My groups"}
            </button>
          ))}
        </div>
        {role === "admin" && (
          <Link to="/tasks/new" className="button primary">
            Add
          </Link>
        )}
      </div>
      {waiting ?? (
        <section className="card section my-tasks">
          {mine.length === 0 && (
            <p className="empty">{role === "admin" ? "No tasks for you. Add one, or give one to someone else." : "No tasks for you yet."}</p>
          )}
          {arrange === "groups" ? (
            <ByGroup tasks={mine} groups={groups.data ?? []} showDone={showDone} toggleDone={() => setShowDone(!showDone)} />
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

// My tasks by the user's own groups, A to Z, then the tasks in none; the ones done under Completed, folded away.
// Each group can be renamed or deleted, and each task moved to another group.
function ByGroup({ tasks, groups, showDone, toggleDone }: { tasks: Task[]; groups: TaskGroup[]; showDone: boolean; toggleDone: () => void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const groupOf = groupOfTasks(groups);
  const open = tasks.filter((t) => t.status !== "done");
  const done = tasks.filter((t) => t.status === "done");
  const ungrouped = open.filter((t) => !groupOf.has(t.id));
  const row = (t: Task) => <TaskRow key={t.id} task={t} groups={{ all: groups, current: groupOf.get(t.id) }} />;

  return (
    <>
      <div className="task-groups-head">
        <p className="muted small">Your groups are yours alone: nobody else sees them, or which group you put a task in.</p>
        <AddGroup />
      </div>
      {groups.map((g) => {
        const inGroup = open.filter((t) => groupOf.get(t.id)?.id === g.id);
        return (
          <div key={g.id} className="task-group task-group-mine">
            {renaming === g.id ? (
              <RenameGroup group={g} onDone={() => setRenaming(null)} />
            ) : (
              <div className="task-group-title">
                <h2>
                  {g.name} <Count n={inGroup.length} />
                </h2>
                <GroupActions group={g} onRename={(on) => setRenaming(on ? g.id : null)} />
              </div>
            )}
            {inGroup.length ? <ul className="task-list">{inGroup.map(row)}</ul> : <p className="muted small">No tasks to do in this group.</p>}
          </div>
        );
      })}
      {ungrouped.length > 0 && (
        <div className="task-group task-group-ungrouped">
          <h2>
            {groups.length ? "Not in a group" : "Your tasks"} <Count n={ungrouped.length} />
          </h2>
          <ul className="task-list">{ungrouped.map(row)}</ul>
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
  const tasks = useTasks();
  const toggle = useToggleDone();
  const removeMany = useDeleteRecords("tasks", "tasks");
  const [status, setStatus] = useUiState("tasksStatusFilter", "open");
  const all = tasks.data ?? [];
  const shown = (t: Task) => status === "" || (status === "open" ? t.status !== "done" : t.status === status);

  return (
    <ListPage
      title="My tasks"
      count={all.filter(shown).length}
      newTo="/tasks/new"
      newLabel="Add"
      placeholder="Search tasks"
      sortKey="All tasks"
      empty="No tasks yet."
      loading={loadingState([tasks])}
      filters={
        <>
          {switcher}
          <select className="filter" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Not done</option>
            <Options labels={TASK_STATUSES} />
            <option value="">All statuses</option>
          </select>
        </>
      }
      deletion={{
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
          <SortHeader column="assignee">Assigned to</SortHeader>
          <SortHeader column="status">Status</SortHeader>
          <SortHeader column="due">Due</SortHeader>
          <SortHeader column="order" className="hide-sm">
            Order
          </SortHeader>
        </>
      }
      rows={all.map((t) => ({
        key: t.id,
        to: `/tasks/${t.id}`,
        label: t.title,
        filteredOut: !shown(t),
        sort: {
          title: t.title,
          assignee: personName(t.assignee),
          status: Object.keys(TASK_STATUSES).indexOf(t.status),
          due: t.due_date,
          order: t.order?.margen_order_id ?? null,
        },
        search: `${t.title} ${personName(t.assignee)} ${t.order?.margen_order_id ?? ""} ${TASK_STATUSES[t.status]}`.toLowerCase(),
        cells: (
          <>
            <td className="tick-cell">
              <DoneTick task={t} toggle={toggle} />
            </td>
            <td>
              <Link to={`/tasks/${t.id}`} className={t.status === "done" ? "task-title-link task-done-title" : "task-title-link"}>
                {t.title}
              </Link>
            </td>
            <td>{t.assignee ? personName(t.assignee) : <Dash />}</td>
            <td>
              <TaskBadge status={t.status} />
            </td>
            <td>
              <DueDate task={t} />
            </td>
            <td className="hide-sm">{t.order ? t.order.margen_order_id : <Dash />}</td>
          </>
        ),
      }))}
    />
  );
}

// One task: what it is, who it's for, and its notes. Admins edit and delete it; the person it's for
// changes its status.
function TaskPage({ task, editing }: { task: Task; editing: boolean }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const { role, userId } = useSignedIn();
  const isAdmin = role === "admin";
  const remove = useDeleteRecord("tasks");
  const toggle = useToggleDone();
  const notes = useNotesAbout("task_id", task.id);
  const groups = useTaskGroups();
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
  const assignee = task.assignee_id === userId ? "You" : task.assignee ? personName(task.assignee) : "Nobody yet";

  return (
    <>
      <BackLink to="/tasks">My tasks</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>
            {task.title} <TaskBadge status={task.status} />
          </h1>
          <p className="muted">
            {[`For ${assignee === "You" ? "you" : assignee}`, task.due_date && `due ${formatDay(task.due_date)}`].filter(Boolean).join(", ")}
          </p>
        </div>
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
            <h2>Details</h2>
            {isAdmin && (
              <Link to={`/tasks/${task.id}/edit`} className="button small">
                Edit
              </Link>
            )}
          </div>
          <dl className="details across">
            {detail("Assigned to", assignee)}
            {detail("Due", <DueDate task={task} />)}
            {detail(
              "Order",
              task.order && task.order_id ? <Link to={`/customs/${task.order_id}`}>{task.order.margen_order_id}</Link> : <Dash />,
            )}
            {detail("Created by", task.created_by === userId ? "You" : (task.created_by_name ?? <Dash />))}
            {detail("Created", formatDate(task.created_at))}
            {task.completed_at && detail("Completed", formatDateTime(task.completed_at))}
            {detail(
              "My group",
              groups.data ? <GroupSelect taskId={task.id} title={task.title} groups={groups.data} current={groupOfTasks(groups.data).get(task.id)} /> : <Dash />,
            )}
          </dl>
        </section>
        {/* The description in a section of its own; its Edit opens the same window as the details'. */}
        <section className="card section half">
          <div className="section-head">
            <h2>Description</h2>
            {isAdmin && (
              <Link to={`/tasks/${task.id}/edit`} className="button small">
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
        <Dialog title="Edit task" onClose={() => navigate(`/tasks/${task.id}`)}>
          <TaskForm task={task} />
        </Dialog>
      )}
    </>
  );
}
