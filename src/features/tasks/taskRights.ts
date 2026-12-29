import { useSignedIn } from "../../auth/AuthProvider";
import { type Task, useProjects } from "../../data/queries";
import { TASK_CREATORS, TASK_STATUSES, visiblePages } from "../../lib/constants";
import { isOpenProject, managesProject } from "../projects/projects";

// What the signed-in user may do with tasks. The database enforces it; these only decide what's shown.

// Whether this user adds, edits and deletes the task: admins, and the Marketing users managing its project.
export function useManagesTask() {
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
export function useChangesTask() {
  const { userId } = useSignedIn();
  const manages = useManagesTask();
  return (task: Pick<Task, "project_id" | "assignee_id"> & { created_by?: string | null }) => task.assignee_id === userId || manages(task);
}

// A design task is done once its design is approved, so nobody just ticks it off; a Designer doesn't reopen one either.
export const finishedByApproval = (task: Pick<Task, "design" | "status">, role: string | null) =>
  Boolean(task.design) && (task.status !== "done" || role === "designer");

// Every status but Done, for those tasks.
export const OPEN_STATUSES = Object.fromEntries(Object.entries(TASK_STATUSES).filter(([status]) => status !== "done"));

// The projects this user can put a task in: every active one for admins, those they manage for Marketing users.
export function useTaskProjects() {
  const { role, userId } = useSignedIn();
  const projects = useProjects();
  return { ...projects, data: (projects.data ?? []).filter((p) => isOpenProject(p) && managesProject(p, role, userId)) };
}

// Admins, Marketing, Designer and Dealer users add tasks anywhere they may; factory users in their factory's projects.
export function useAddsTasks() {
  const { role } = useSignedIn();
  const projects = useTaskProjects();
  return (TASK_CREATORS as readonly string[]).includes(role ?? "") || (role === "factory" && projects.data.length > 0);
}

// One task: what it is, who it's for, and its notes. Admins and the Marketing users managing its project edit and
// delete it; the person it's for changes its status.
// Whether the signed-in user has the Projects page (Athletes don't: they see a project's name, not a link).
export function useOpensProjects() {
  const { role } = useSignedIn();
  return visiblePages(role).some((p) => p.name === "projects");
}
