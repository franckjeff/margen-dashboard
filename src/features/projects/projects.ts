import { todayIso } from "../../components/DatePicker";
import type { Project, ProjectPerson } from "../../data/queries";
import type { Role } from "../../lib/roles";

// Who manages a project, as the database decides it (private.my_managed_projects): admins, and the Marketing users who
// own it, made it or are one of its Delegate Admins. They see all of it; anyone else in it sees its details and their
// own tasks only.
export function managesProject(project: Pick<Project, "owner_id" | "created_by" | "delegates" | "factory_id">, role: Role, userId: string) {
  if (role === "admin") return true;
  // A factory user sees only their own factory's projects (and those where they have a task): every user at the
  // factory runs its projects.
  if (role === "factory") return Boolean(project.factory_id);
  return role === "marketing" && (project.owner_id === userId || project.created_by === userId || project.delegates.some((d) => d.user_id === userId));
}

// Admins and Marketing users start projects and own them; factory users start their factory's.
export const startsProjects = (role: Role) => role === "admin" || role === "marketing" || role === "factory";

// Admins and the project's owner choose its Delegate Admins.
export const choosesDelegates = (project: Pick<Project, "owner_id">, role: Role, userId: string) =>
  role === "admin" || (role === "marketing" && project.owner_id === userId);

// "Ann Smith", or their email when they have no name.
export const projectPersonName = (p: Pick<ProjectPerson, "first_name" | "last_name" | "email">) =>
  [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.email || "Someone";

// Whether a project is still open: Active or In progress, not Done or Archived.
export const isOpenProject = (project: Pick<Project, "status">) => project.status === "active" || project.status === "in_progress";

// Whether a project is past its due date, or due within the next 3 days, while it's still open.
export function dueSoon(project: Pick<Project, "due_date" | "status">, today = new Date()) {
  if (!isOpenProject(project) || !project.due_date) return false;
  const due = new Date(`${project.due_date}T00:00:00`);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return due.getTime() - start.getTime() <= 3 * 24 * 60 * 60 * 1000;
}

// Projects soonest due first, then those with no due date, each group by name.
export const byDueDate = <P extends Pick<Project, "due_date" | "name">>(projects: P[]) =>
  [...projects].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.name.localeCompare(b.name));

// How a project's tasks stand: done, started, past their due date, and the open one due next (today or later).
export function projectProgress<T extends { status: string; due_date: string | null }>(tasks: T[], today = todayIso()) {
  const dated = tasks.filter((t) => t.status !== "done" && t.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  return {
    done: tasks.filter((t) => t.status === "done").length,
    started: tasks.filter((t) => t.status === "in_progress").length,
    late: dated.filter((t) => t.due_date! < today).length,
    next: dated.find((t) => t.due_date! >= today),
  };
}
