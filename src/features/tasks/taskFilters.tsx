import { Options } from "../../components/ui";
import type { Task } from "../../data/queries";
import { TASK_STATUSES } from "../../lib/constants";
import { useUiState } from "../../lib/uiState";
import { LabelFilter, hasLabel } from "../labels/labels";
import { ownerName } from "./tasks";

// The project filter's choice for tasks in no project.
const NONE = "none";

// A filter that narrows the list stands out from those left on All.
const filterClass = (narrows: boolean) => (narrows ? "filter on" : "filter");

// The filters every Tasks view shares (status, project, label, and on All tasks and Given by me the owner),
// remembered while switching between All tasks, My tasks and Given by me.
export function useTaskFilters(tasks: Task[]) {
  const [status, setStatus] = useUiState("tasksStatusFilter", "open");
  const [project, setProject] = useUiState("tasksProjectFilter", "");
  const [label, setLabel] = useUiState("tasksLabelFilter", "");
  const [owner, setOwner] = useUiState("tasksOwnerFilter", "");
  // Everyone who has tasks, A to Z; a choice nobody has tasks for any more goes back to all.
  const owners = [...new Map(tasks.filter((t) => t.assignee_id).map((t) => [t.assignee_id as string, ownerName(t) ?? ""])).entries()].sort(([, a], [, b]) => a.localeCompare(b));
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
      <select className={filterClass(status !== "")} aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="open">Not done</option>
        <Options labels={TASK_STATUSES} />
        <option value="">All statuses</option>
      </select>
      <select className={filterClass(projectNow !== "")} aria-label="Filter by project" value={projectNow} onChange={(e) => setProject(e.target.value)}>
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
    <select className={filterClass(ownerNow !== "")} aria-label="Filter by owner" value={ownerNow} onChange={(e) => setOwner(e.target.value)}>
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
