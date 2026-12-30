import { Suspense, lazy, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { FormButtons, Needed, Optional, Options } from "../../components/ui";
import { saveRow, useSaveRecord } from "../../data/mutations";
import { type OrderChoice, type Project, type Task, useDesignLocations, useLabels, useOpenOrders, useProjectPeople, useProjects } from "../../data/queries";
import { TASK_ROLES, TASK_ROLE_HEADINGS, TASK_STATUSES } from "../../lib/constants";
import { formValues, orNull } from "../../lib/forms";
import { messageOf } from "../../lib/supabase";
import { storeHeldPictures } from "../../lib/pictures";
import { ACCESS_LEVEL_LABELS, type Role, accessLevelOf } from "../../lib/roles";
import { showPath } from "../designs/designApi";
import { type FolderChoice, FolderPick, chooseFolder, folderProblem } from "../designs/FolderPick";
import { LabelPicker, labelIdsFrom, saveLabels } from "../labels/labels";
import { projectPersonName } from "../projects/projects";
import { addTaskFiles, taskFilesKey } from "./taskFiles";
import { OPEN_STATUSES, finishedByApproval, useTaskProjects } from "./taskRights";
import { taskPath } from "./tasks";

// The description's formatting toolbar, loaded when the form opens.
const RichTextEditor = lazy(() => import("../../components/RichTextEditor"));

export function TaskForm({ task, projectId }: { task?: Task; projectId?: string }) {
  const { role, userId } = useSignedIn();
  const isAdmin = role === "admin";
  const save = useSaveRecord("tasks");
  const { notify } = useNotice();
  const queryClient = useQueryClient();
  const users = useProjectPeople();
  const orders = useOpenOrders();
  const projects = useTaskProjects();
  const allProjects = useProjects();
  // The project chosen in the form: in an Admins only one, the task can only be given to an admin.
  const [chosenProject, setChosenProject] = useState(task ? (task.project_id ?? "") : (projectId ?? ""));
  // Who it's given to: an automation account adds the Automation label, a Designer the Design label.
  const [assignee, setAssignee] = useState(task ? (task.assignee_id ?? "") : userId);
  // A design task (one with the Design label) works in a OneDrive folder approved for its Designer.
  const [title, setTitle] = useState(task?.title ?? "");
  const [chosenLabels, setChosenLabels] = useState<string[]>([]);
  const [folder, setFolder] = useState<FolderChoice | null>(null);
  const [changingFolder, setChangingFolder] = useState(false);
  // Documents dropped on the description, stored once the task is saved. Only admins add files to tasks.
  const [documents, setDocuments] = useState<File[]>([]);
  const designLabel = useLabels().data?.find((l) => l.purpose === "design")?.id;
  const isDesign = Boolean(designLabel && chosenLabels.includes(designLabel));
  const locations = useDesignLocations(isDesign);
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
  // Whoever it's given to when they're a Designer; otherwise the Designer it already has.
  const given = people.find((u) => u.id === assignee && u.role === "designer");
  const designer = given ? { id: given.id, name: projectPersonName(given) } : task?.design?.designer_id ? { id: task.design.designer_id, name: task.design.designer_name ?? "The Designer" } : null;
  // The folder it has is kept while it's inside one approved for that Designer.
  const path = task?.design?.folder_id ? task.design.path : null;
  const keepsFolder = Boolean(path && designer && locations.data?.some((l) => l.designer_id === designer.id && !l.removed_at && `${path}/`.startsWith(`${l.path}/`)));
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
          const setsFolder = Boolean(isDesign && designer && folder && (!keepsFolder || changingFolder));
          const badFolder = setsFolder && folderProblem(folder);
          if (badFolder) return notify("error", `Design folder: ${badFolder}`);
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
              const problems: string[] = [];
              if (setsFolder) await chooseFolder(savedId, folder!).catch((e) => problems.push(`But its design folder isn't set: ${messageOf(e)}`));
              const stored = await storeHeldPictures(row.description, { task_id: savedId });
              if (stored) {
                await saveRow("tasks", { description: stored.html }, savedId);
                if (stored.failed) problems.push(`${stored.failed === 1 ? "A picture" : `${stored.failed} pictures`} couldn't be stored. Add it again with Edit.`);
              }
              const failed = documents.length ? await addTaskFiles(savedId, documents) : [];
              if (documents.length) await queryClient.invalidateQueries({ queryKey: taskFilesKey(savedId) });
              if (failed.length) problems.push(`Couldn't add ${failed.join("; ")}`);
              return problems.join(" ");
            },
          });
        }}
      >
        <label>
          <Needed>Task</Needed>
          <input name="title" required autoFocus autoComplete="off" defaultValue={task?.title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" />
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
                <Options labels={finishedByApproval(task, role) ? OPEN_STATUSES : TASK_STATUSES} />
              </select>
            </label>
          )}
        </div>
        <LabelPicker initial={task?.labels} role={role} automation={users.isPending ? undefined : Boolean((users.data ?? []).find((u) => u.id === assignee)?.automation)} designer={Boolean(given)} onChosen={setChosenLabels} />
        {isDesign &&
          (!designer ? (
            <p className="muted small">Its OneDrive folder is chosen once the task is given to a Designer.</p>
          ) : task?.design?.state === "in_review" ? null : keepsFolder && !changingFolder ? (
            <p className="small">
              <span className="field-label">Design folder</span> {showPath(path)}{" "}
              <button type="button" className="link-button" onClick={() => setChangingFolder(true)}>
                Change
              </button>
            </p>
          ) : (
            <FolderPick key={designer.id} designer={designer} title={title} onChange={setFolder} />
          ))}
        <Suspense fallback={<p className="muted small">Loading the description…</p>}>
          <RichTextEditor
            name="description"
            label={<Optional>Description</Optional>}
            initial={task?.description}
            placeholder="Details, links, what done looks like…"
            pictures={task ? { task_id: task.id } : undefined}
            onDocuments={isAdmin ? (files) => setDocuments((have) => [...have, ...files]) : undefined}
          />
        </Suspense>
        {documents.length > 0 && (
          <ul className="file-list" aria-label="Files to add">
            {documents.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <span className="file-chip">{f.name}</span>
                <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => setDocuments(documents.filter((_, j) => j !== i))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        {adminsOnly && <p className="muted small">The project is Admins only: its tasks can only be given to admins.</p>}
        <p className="muted small">The person you give it to gets an email, unless it's you.</p>
        <FormButtons label={task ? "Save changes" : "Add task"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding a task happens in a window over the list (#/tasks/new), or over a project's page (#/tasks/new?project=<id>,
// where the project is chosen already); it opens the new one's page.
export function AddTask() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const projectId = params.get("project") ?? undefined;
  return (
    <Dialog title="Add task" onClose={() => navigate(projectId ? `/projects/${projectId}` : "/tasks")}>
      <TaskForm projectId={projectId} />
    </Dialog>
  );
}
