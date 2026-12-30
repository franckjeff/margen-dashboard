import { todayIso } from "../../components/DatePicker";
import { Suspense, lazy, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { LockIcon } from "../../components/icons";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { RichText } from "../../components/RichText";
import { daysAway, formatLongDay } from "../../components/StepLine";
import { BackLink, Count, Dash, FormButtons, Missing, Options, OrDash, Optional, QueryGate, StatusSelect, loadingState, Needed } from "../../components/ui";
import { expectRows, useDbAction, useDeleteRecord, useSaveRecord } from "../../data/mutations";
import {
  countNotes,
  useCalls,
  useProjectPeople,
  useProjects,
  useTasks,
  type Project,
  type Task,
} from "../../data/queries";
import { PROJECT_STATUSES, PROJECT_TONES } from "../../lib/constants";
import { formatDate, formatDateTime, formatDay, plural } from "../../lib/format";
import { deleteMessage, formValues, orNull } from "../../lib/forms";
import { ROLE_LABELS, type Role } from "../../lib/roles";
import { supabase, unwrap } from "../../lib/supabase";
import { useUiState } from "../../lib/uiState";
import { LabelFilter, LabelPicker, LabelTags, hasLabel, labelIdsFrom, saveLabels } from "../labels/labels";
import { NotesSection } from "../notes/NotesSection";
import { DoneTick, DueDate, useToggleDone } from "../tasks/TaskTick";
import { DesignBadge, TaskBadge } from "../tasks/TaskBadge";
import { choosesDelegates, dueSoon, isOpenProject, managesProject, projectPersonName, projectProgress, startsProjects, byDueDate } from "./projects";
import { isLongDescription } from "../tasks/taskFiles";
import { taskPath } from "../tasks/tasks";
import { ProjectHistory } from "./ProjectHistory";

// Projects: shared work with an owner (an admin or Marketing user), a due date and a description, holding tasks, notes
// and calls. Admins see and change every project. An Admins only project, and everything in it, is for admins
// alone: its owner is an admin and its tasks are only given to admins. Marketing users manage the projects they own, made or are a
// Delegate Admin of. Anyone with a task in a project sees its details and their own tasks only. The database
// enforces all of it.

// The description's formatting toolbar, loaded when the form opens.
const RichTextEditor = lazy(() => import("../../components/RichTextEditor"));

export const ProjectBadge = ({ status }: { status: string }) => (
  <span className={`status tone-${PROJECT_TONES[status]}`}>{PROJECT_STATUSES[status] ?? status}</span>
);

// The Projects list's sections: shared projects, then private (Admins only) ones. A section with none shown is left out.
export const PROJECT_SECTIONS = [
  { key: "shared", label: "Projects" },
  { key: "private", label: "Private projects" },
];

// Marks a project only admins see (only admins ever see it).
export const AdminsOnlyBadge = ({ project }: { project: Pick<Project, "admins_only"> }) =>
  project.admins_only ? <span className="status tone-muted">Admins only</span> : null;

function ProjectForm({ project }: { project?: Project }) {
  const { role, userId } = useSignedIn();
  const save = useSaveRecord("projects");
  const { notify } = useNotice();
  const isAdmin = role === "admin";
  // Admins choose the owner: an admin or Marketing user. A Marketing user's new project is theirs.
  const people = useProjectPeople(isAdmin);
  // Admins only: nobody but admins sees the project, so only an admin owns it. Not for a factory's project.
  const offersAdminsOnly = isAdmin && !project?.factory_id;
  const [adminsOnly, setAdminsOnly] = useState(project?.admins_only ?? false);
  const owners = (people.data ?? []).filter((p) => p.role === "admin" || (!adminsOnly && p.role === "marketing"));
  const back = project ? `/projects/${project.id}` : "/projects";

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        const v = formValues(event);
        if (!v.name.trim()) return notify("error", "The project needs a name.");
        const row = {
          name: v.name.trim(),
          description: orNull(v.description),
          due_date: orNull(v.due_date),
          ...(project ? { status: v.status } : {}),
          ...(isAdmin ? { owner_id: v.owner_id || userId } : project ? {} : { owner_id: userId }),
          ...(offersAdminsOnly ? { admins_only: adminsOnly } : {}),
        };
        save.mutate({ row, id: project?.id, label: `"${row.name}"`, after: (savedId) => saveLabels("project", savedId, labelIdsFrom(v.label_ids)) });
      }}
    >
      <label>
        <Needed>Project</Needed>
        <input name="name" required autoFocus autoComplete="off" maxLength={120} defaultValue={project?.name} placeholder="e.g. 2027 team kit launch" />
      </label>
      <div className="field-row">
        {isAdmin && (
          <label>
            Owner
            {/* Drawn again once the people have loaded, so it starts on the right one. */}
            <select
              key={`${people.isPending ? "loading" : "ready"}-${adminsOnly}`}
              name="owner_id"
              defaultValue={adminsOnly && !owners.some((o) => o.id === project?.owner_id) ? userId : (project?.owner_id ?? userId)}
              disabled={people.isPending}
            >
              {!adminsOnly && project?.owner_id && !owners.some((o) => o.id === project.owner_id) && (
                <option value={project.owner_id}>{project.owner_name ?? "Current owner"}</option>
              )}
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {projectPersonName(o)}
                  {o.id === userId ? " (you)" : ""} · {ROLE_LABELS[o.role as Role]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <Optional>Due date</Optional>
          <input type="date" name="due_date" defaultValue={project?.due_date ?? ""} />
        </label>
        {project && (
          <label>
            Status
            <select name="status" defaultValue={project.status}>
              <Options labels={PROJECT_STATUSES} />
            </select>
          </label>
        )}
      </div>
      {offersAdminsOnly && (
        <label className="check-row">
          <input type="checkbox" checked={adminsOnly} onChange={(e) => setAdminsOnly(e.target.checked)} />
          <span>
            <strong>Admins only</strong>
            <span className="muted small block">
              No one else sees the project or its tasks, notes and history, and its tasks can only be given to admins.
            </span>
          </span>
        </label>
      )}
      <LabelPicker initial={project?.labels} role={role} />
      <Suspense fallback={<p className="muted small">Loading the description…</p>}>
        <RichTextEditor name="description" label={<Optional>Description</Optional>} initial={project?.description} placeholder="What the project is for, and what done looks like" />
      </Suspense>
      {!project && !isAdmin && <p className="muted small">You own the projects you start. An admin can give one to someone else.</p>}
      {isAdmin && <p className="muted small">The owner gets an email, unless it&apos;s you.</p>}
      <FormButtons label={project ? "Save changes" : "Add project"} cancel={back} busy={save.isPending} />
    </form>
  );
}

function AddProject() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add project" onClose={() => navigate("/projects")}>
      <ProjectForm />
    </Dialog>
  );
}

export function ProjectsPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const projects = useProjects();
  const { role, userId } = useSignedIn();

  if (id && id !== "new") {
    return (
      <QueryGate queries={[projects]}>
        {() => {
          const project = projects.data!.find((p) => p.id === id);
          return project ? (
            <ProjectPage project={project} editing={editing && managesProject(project, role, userId)} />
          ) : (
            <Missing back="/projects" backLabel="Projects" what="project" />
          );
        }}
      </QueryGate>
    );
  }
  return (
    <>
      {id === "new" && startsProjects(role) && <AddProject />}
      <ProjectList />
    </>
  );
}

// Every project this user can see: the active ones first, by default; a filter by status and by owner.
function ProjectList() {
  const { role, userId } = useSignedIn();
  const projects = useProjects();
  const tasks = useTasks();
  // "open": Active and In progress together, the usual view.
  const [status, setStatus] = useUiState("projectsStatus", "open");
  const [owner, setOwner] = useUiState("projectsOwnerFilter", "");
  const [label, setLabel] = useUiState("projectsLabelFilter", "");
  const all = projects.data ?? [];
  // Until a column is chosen: soonest due first.
  const byDue = byDueDate(all);
  const openTasks = (id: string) => (tasks.data ?? []).filter((t) => t.project_id === id && t.status !== "done").length;
  const owners = [...new Map(all.filter((p) => p.owner_id).map((p) => [p.owner_id!, p.owner_name ?? "Someone"])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const shown = (p: Project) => (status === "" || (status === "open" ? isOpenProject(p) : p.status === status)) && (owner === "" || p.owner_id === owner) && hasLabel(p.labels, label);

  const open = all.filter(isOpenProject);
  const late = open.filter((p) => p.due_date && p.due_date < todayIso()).length;

  return (
    <ListPage
      title="Projects"
      count={all.filter(shown).length}
      intro={open.length ? `${open.length} open${late ? `, ${late} past ${late === 1 ? "its" : "their"} due date` : ""}.` : undefined}
      newTo={startsProjects(role) ? "/projects/new" : undefined}
      newLabel="Add"
      placeholder="Search projects"
      noSearch
      empty={
        role === "factory"
          ? "No projects yet. Add one to gather your factory's tasks and notes."
          : startsProjects(role)
            ? "No projects yet. Add one to gather its tasks, notes and calls."
            : "You have no task in any project yet."
      }
      loading={loadingState([projects, tasks])}
      filters={
        <>
          <select className="filter" aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Open</option>
            <Options labels={PROJECT_STATUSES} />
            <option value="">All statuses</option>
          </select>
          <select className="filter" aria-label="Filter by owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">All owners</option>
            {owners.map(([id, name]) => (
              <option key={id} value={id}>
                {id === userId ? "You" : name}
              </option>
            ))}
          </select>
          <LabelFilter value={label} onChange={setLabel} />
        </>
      }
      head={
        <>
          <SortHeader column="name">Project</SortHeader>
          <SortHeader column="owner">Owner</SortHeader>
          <SortHeader column="status">Status</SortHeader>
          <SortHeader column="due">Due</SortHeader>
          <SortHeader column="tasks" className="hide-sm">
            Open tasks
          </SortHeader>
        </>
      }
      // Private (Admins only) projects in a section of their own, below the shared ones. Only admins ever have any.
      groups={PROJECT_SECTIONS}
      separate
      rows={byDue.map((p) => ({
        key: p.id,
        to: `/projects/${p.id}`,
        label: p.name,
        group: p.admins_only ? "private" : "shared",
        filteredOut: !shown(p),
        sort: {
          name: p.name,
          owner: p.owner_name ?? "",
          status: Object.keys(PROJECT_STATUSES).indexOf(p.status),
          due: p.due_date,
          tasks: openTasks(p.id),
        },
        search: `${p.name} ${p.owner_name ?? ""} ${PROJECT_STATUSES[p.status]}`.toLowerCase(),
        cells: (
          <>
            <td>
              {p.admins_only && <LockIcon label="Admins only: only admins can see this project" />}
              <Link to={`/projects/${p.id}`}>{p.name}</Link> <AdminsOnlyBadge project={p} /> <LabelTags links={p.labels} />
            </td>
            <td>{p.owner_id === userId ? "You" : <OrDash>{p.owner_name}</OrDash>}</td>
            <td>
              <ProjectBadge status={p.status} />
            </td>
            <td>{p.due_date ? <span className={dueSoon(p) ? "due overdue" : "due"}>{formatDay(p.due_date)}</span> : <Dash />}</td>
            <td className="hide-sm">{openTasks(p.id)}</td>
          </>
        ),
      }))}
    />
  );
}

// One project. Its managers see and change all of it; anyone else in it sees its details and their own tasks.
function ProjectPage({ project, editing }: { project: Project; editing: boolean }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const { role, userId } = useSignedIn();
  const isAdmin = role === "admin";
  const manages = managesProject(project, role, userId);
  // Marketing users see all of every project; they change only the ones they manage.
  const seesAll = manages || role === "marketing";
  const remove = useDeleteRecord("projects");
  const label = `"${project.name}"`;
  const setStatus = useDbAction({
    tables: ["projects"],
    run: async (status: string) =>
      expectRows(
        unwrap(await supabase.from("projects").update({ status }).eq("id", project.id).select("id")),
        `${label} wasn't changed. You may not have permission.`,
      ),
    success: (status) => `${label} is now ${PROJECT_STATUSES[status]}.`,
    failure: () => `Couldn't change ${label}`,
  });
  const tasks = (useTasks().data ?? []).filter((t) => t.project_id === project.id);
  const openTasks = tasks.filter((t) => t.status !== "done").length;

  const detail = (term: string, value: ReactNode) => (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
  const changeStatus = async (status: string) => {
    if (status === "done" && openTasks > 0 && !(await ask(`${label} still has ${plural(openTasks, "open task")}. Mark it done anyway?`))) return;
    setStatus.mutate(status);
  };

  const long = isLongDescription(project.description);
  const edit = (what: string) =>
    manages && (
      <Link to={`/projects/${project.id}/edit`} aria-label={`Edit ${what}`}>
        Edit
      </Link>
    );
  const description = project.description ? <RichText value={project.description} /> : <p className="muted">None yet</p>;

  return (
    <div className="record-page project-page">
      <BackLink to="/projects">Projects</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{project.name}</h1>
          <div className="task-for">
            <span className="muted">
              Owned by <strong>{project.owner_id === userId ? "you" : (project.owner_name ?? "nobody")}</strong>
            </span>
            <ProjectBadge status={project.status} />
            <AdminsOnlyBadge project={project} />
            <LabelTags links={project.labels} />
          </div>
        </div>
        <div className="page-actions">
          {manages && (
            <StatusSelect name="Project status" value={project.status} labels={PROJECT_STATUSES} disabled={setStatus.isPending} onChange={changeStatus} />
          )}
          {isAdmin && (
            <button
              type="button"
              className="danger"
              disabled={remove.isPending}
              onClick={async () => {
                const notes = await countNotes("project_id", [project.id]);
                const message = deleteMessage(label, [
                  "Its tasks and calls stay, outside any project.",
                  notes > 0 && `Its ${plural(notes, "note")} will be deleted too.`,
                ]);
                if (await ask(message)) remove.mutate({ id: project.id, label });
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>
      <section className="card" aria-label="Progress and details">
        <ProjectProgress tasks={tasks} seesAll={seesAll} />
        <div className={long ? "record-facts two" : "record-facts"}>
          <div>
            <h3>Due</h3>
            {project.due_date ? (
              <>
                <p className="big-day">{formatLongDay(project.due_date)}</p>
                {isOpenProject(project) && <p className={dueSoon(project) ? "warn-text strong" : "muted"}>{daysAway(project.due_date)}</p>}
              </>
            ) : (
              <>
                <p className="big-day">No due date</p>
                {manages && isOpenProject(project) && (
                  <p>
                    <Link to={`/projects/${project.id}/edit`}>Set a date</Link>
                  </p>
                )}
              </>
            )}
          </div>
          <div>
            <div className="fact-head">
              <h3>Details</h3>
              {edit("details")}
            </div>
            <dl className="facts">
              {project.factory_id && role !== "factory" && detail("Factory", <OrDash>{project.factory?.name}</OrDash>)}
              {isAdmin && detail("Who sees it", project.admins_only ? "Admins only" : "Everyone in it")}
              {detail("Created", [formatDate(project.created_at), project.created_by === userId ? "by you" : project.created_by_name && `by ${project.created_by_name}`].filter(Boolean).join(", "))}
            </dl>
          </div>
          {!long && (
            <div>
              <div className="fact-head">
                <h3>Description</h3>
                {edit("description")}
              </div>
              {description}
            </div>
          )}
        </div>
      </section>
      {long && (
        <section className="card section">
          <div className="section-head">
            <h2>Description</h2>
            {edit("description")}
          </div>
          {description}
        </section>
      )}
      {seesAll ? (
        <div className="record-row wide-first">
          <div className="record-column">
            <section className="card section">
              <ProjectTasks project={project} tasks={tasks} manages={manages} seesAll={seesAll} />
            </section>
            {/* Factory users have no Delegate Admins or calls; an Admins only project has no Delegate Admins. */}
            {role !== "factory" && (
              <section className="card section">
                <ProjectCalls project={project} manages={manages} />
              </section>
            )}
            {role !== "factory" && !project.admins_only && (
              <section className="card section">
                <Delegates project={project} />
              </section>
            )}
          </div>
          <div className="record-column">
            <section className="card section">
              <NotesSection subject={{ project_id: project.id }} placeholder="Add a note: an update, a decision, what's next…" />
            </section>
            <section className="card section">
              <ProjectHistory projectId={project.id} />
            </section>
          </div>
        </div>
      ) : (
        <section className="card section">
          <ProjectTasks project={project} tasks={tasks} manages={manages} seesAll={seesAll} />
        </section>
      )}
      {editing && (
        <Dialog title="Edit project" onClose={() => navigate(`/projects/${project.id}`)}>
          <ProjectForm project={project} />
        </Dialog>
      )}
    </div>
  );
}

// How much of the project is done: its tasks as a bar, then what's late and what's due next.
function ProjectProgress({ tasks, seesAll }: { tasks: Task[]; seesAll: boolean }) {
  const { done, started, late, next } = projectProgress(tasks);
  if (!tasks.length) return <div className="record-top muted">{seesAll ? "No tasks yet, so there's no progress to show." : "No tasks for you here."}</div>;
  return (
    <div className="record-top">
      <p className="big-day">
        {seesAll ? `${done} of ${plural(tasks.length, "task")} done` : `Your tasks: ${done} of ${tasks.length} done`}
      </p>
      <div className="project-bar" aria-hidden="true">
        <span className="done" style={{ flexGrow: done }} />
        <span className="now" style={{ flexGrow: started }} />
        <span style={{ flexGrow: tasks.length - done - started }} />
      </div>
      <p className="project-bar-key">
        <span className="done">{done} done</span>
        <span className="now">{started} in progress</span>
        <span>{tasks.length - done - started} to do</span>
        {late > 0 && <strong className="overdue">{late} overdue</strong>}
      </p>
      {next && (
        <p>
          <span className="muted">Next due:</span> <Link to={taskPath(next)}>{next.title}</Link> <span className="muted">{formatDay(next.due_date!)}</span>
        </p>
      )}
    </div>
  );
}

// The project's tasks: all of them for its managers and Marketing users, only their own for anyone else (the database
// shows no others). Only its managers add tasks; anyone ticks off their own.
function ProjectTasks({ project, tasks, manages, seesAll }: { project: Project; tasks: Task[]; manages: boolean; seesAll: boolean }) {
  const { userId } = useSignedIn();
  const toggle = useToggleDone();
  const open = tasks.filter((t) => t.status !== "done");
  // Done tasks stay in the list, crossed out, below the open ones: the most recently finished first.
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
  const row = (t: Task) => (
    <li key={t.id} className={t.status === "done" ? "task-row done" : "task-row"}>
      <DoneTick task={t} toggle={toggle} canChange={manages || t.assignee_id === userId} />
      <Link to={taskPath(t)} className="task-title">
        {t.title}
      </Link>
      <span className="task-meta">
        <LabelTags links={t.labels} />
        {t.status === "in_progress" && <TaskBadge status={t.status} />}
        <DesignBadge task={t} />
        <span className="muted">{t.assignee_id === userId ? "You" : (t.assignee_name ?? "Nobody yet")}</span>
        {t.status === "done" ? t.completed_at && <span className="muted">Done {formatDay(t.completed_at.slice(0, 10))}</span> : t.due_date && <DueDate task={t} />}
      </span>
    </li>
  );
  return (
    <>
      <div className="section-head">
        <h2>
          {seesAll ? "Tasks" : "Your tasks"}{" "}
          {tasks.length > 0 && (
            <span className="task-counts">
              <Count n={open.length} /> open <Count n={done.length} /> done
            </span>
          )}
        </h2>
        {manages && (
          <Link to={`/tasks/new?project=${project.id}`} className="button small">
            Add task
          </Link>
        )}
      </div>
      {tasks.length === 0 && (
        <p className="empty">{manages ? "No tasks yet. Add one, and give it to someone." : seesAll ? "No tasks yet." : "No tasks for you here."}</p>
      )}
      {tasks.length > 0 && <ul className="task-list">{[...open, ...done].map(row)}</ul>}
    </>
  );
}

// The Marketing users who manage the project with its owner. Admins and the owner add and remove them.
function Delegates({ project }: { project: Project }) {
  const { role, userId } = useSignedIn();
  const ask = useConfirm();
  const chooses = choosesDelegates(project, role, userId);
  const people = useProjectPeople(chooses);
  const [adding, setAdding] = useState("");
  const candidates = (people.data ?? []).filter((p) => p.role === "marketing" && p.id !== project.owner_id && !project.delegates.some((d) => d.user_id === p.id));
  const add = useDbAction({
    tables: ["project_delegates"],
    run: async (userId: string) => unwrap(await supabase.from("project_delegates").insert({ project_id: project.id, user_id: userId })),
    success: () => {
      setAdding("");
      return "Added a Delegate Admin. They get an email.";
    },
    failure: () => "Couldn't add the Delegate Admin",
  });
  const removeOne = useDbAction({
    tables: ["project_delegates"],
    run: async (userId: string) =>
      expectRows(
        unwrap(await supabase.from("project_delegates").delete().eq("project_id", project.id).eq("user_id", userId).select("user_id")),
        "The Delegate Admin wasn't removed. You may not have permission.",
      ),
    success: () => "Removed the Delegate Admin.",
    failure: () => "Couldn't remove the Delegate Admin",
  });

  return (
    <>
      <h2>
        Delegate Admins <Count n={project.delegates.length} />
      </h2>
      <p className="muted small">Marketing users who manage this project with its owner: everything but deleting it or changing its owner.</p>
      {project.delegates.length ? (
        <ul className="link-list">
          {project.delegates.map((d) => (
            <li key={d.user_id}>
              <span>{d.user_id === userId ? "You" : (d.user_name ?? "Someone")}</span>
              {chooses && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${d.user_name ?? "this Delegate Admin"}`}
                  disabled={removeOne.isPending}
                  onClick={async () => (await ask(`Remove ${d.user_name ?? "this person"} as a Delegate Admin of "${project.name}"?`)) && removeOne.mutate(d.user_id)}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">None yet.</p>
      )}
      {chooses && (
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (adding) add.mutate(adding);
          }}
        >
          <select aria-label="Add a Delegate Admin" value={adding} onChange={(e) => setAdding(e.target.value)} disabled={people.isPending}>
            <option value="">{candidates.length ? "Choose a Marketing user" : "No other Marketing users"}</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {projectPersonName(p)}
              </option>
            ))}
          </select>
          <button type="submit" className="small" disabled={!adding || add.isPending}>
            Add
          </button>
        </form>
      )}
    </>
  );
}

// The project's calls (admins and Marketing users only see calls). Its managers put calls in it and take them out.
function ProjectCalls({ project, manages }: { project: Project; manages: boolean }) {
  const calls = useCalls();
  const [adding, setAdding] = useState("");
  const all = calls.data ?? [];
  const inProject = all.filter((c) => c.project_id === project.id);
  const free = all.filter((c) => !c.project_id);
  const link = useDbAction({
    tables: ["calls"],
    run: async ({ id, into }: { id: string; into: string | null }) =>
      expectRows(
        unwrap(await supabase.from("calls").update({ project_id: into }).eq("id", id).select("id")),
        "The call wasn't changed. You may not have permission.",
      ),
    success: ({ into }) => {
      setAdding("");
      return into ? `Added the call to "${project.name}".` : `Took the call out of "${project.name}".`;
    },
    failure: () => "Couldn't change the call",
  });

  return (
    <>
      <h2>
        Calls <Count n={inProject.length} />
      </h2>
      {loadingState([calls]) ??
        (inProject.length ? (
          <ul className="link-list">
            {inProject.map((c) => (
              <li key={c.id}>
                <Link to={`/calls/${c.id}`}>{c.title}</Link>
                <span className="muted small">{formatDateTime(c.scheduled_at)}</span>
                {manages && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Take ${c.title} out of the project`}
                  disabled={link.isPending}
                  onClick={() => link.mutate({ id: c.id, into: null })}
                >
                  ×
                </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">No calls in this project.</p>
        ))}
      {manages && (
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (adding) link.mutate({ id: adding, into: project.id });
        }}
      >
        <select aria-label="Add a call" value={adding} onChange={(e) => setAdding(e.target.value)} disabled={calls.isPending}>
          <option value="">{free.length ? "Choose a call not in a project" : "No calls outside a project"}</option>
          {free.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title} · {formatDate(c.scheduled_at)}
            </option>
          ))}
        </select>
        <button type="submit" className="small" disabled={!adding || link.isPending}>
          Add
        </button>
      </form>
      )}
    </>
  );
}

