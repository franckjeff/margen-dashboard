import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { type Task, useTasks } from "../../data/queries";
import { plural } from "../../lib/format";
import { useUiState } from "../../lib/uiState";
import { CompletedGroup, TaskGroup, TaskRow, TasksHead, type Views } from "./TaskRows";
import { useTaskFilters } from "./taskFilters";
import { useAddsTasks, useOpensProjects } from "./taskRights";
import { DUE_GROUPS, dueGroup, groupTasks, isToReview } from "./tasks";

type Arrange = "due" | "projects";

const row = (t: Task) => <TaskRow key={t.id} task={t} />;

// What needs the user, whatever the filters show: "5 overdue, 2 designs waiting for your review, 1 due today".
function Summary({ tasks, userId }: { tasks: Task[]; userId: string | null | undefined }) {
  const open = tasks.filter((t) => t.status !== "done");
  if (!open.length) return "Nothing to do";
  const toReview = open.filter((t) => isToReview(t, userId)).length;
  const due = (group: string) => open.filter((t) => !isToReview(t, userId) && dueGroup(t) === group).length;
  const [late, today, week] = [due("overdue"), due("today"), due("week")];
  const parts: ReactNode[] = [
    late > 0 && <strong className="overdue">{late} overdue</strong>,
    toReview > 0 && <strong className="warn-text">{plural(toReview, "design")} waiting for your review</strong>,
    today > 0 && `${today} due today`,
    week > 0 && `${week} due in the next 7 days`,
  ].filter(Boolean);
  if (!parts.length) return `${open.length} to do, nothing due in the next 7 days`;
  return parts.map((part, n) => (
    <span key={n}>
      {n > 0 && ", "}
      {part}
    </span>
  ));
}

// The signed-in user's tasks: the designs waiting for their review, then the others by when they're due; or all of them
// by project. Completed ones are folded away.
export function MyTasks({ views }: { views: Views }) {
  const { userId } = useSignedIn();
  const tasks = useTasks();
  const addsTasks = useAddsTasks();
  const [chosen, setArrange] = useUiState<Arrange | "groups">("tasksArrange", "due");
  // "groups" was the arrangement before projects replaced task groups.
  const arrange: Arrange = chosen === "due" ? "due" : "projects";
  const [showDone, setShowDone] = useUiState("tasksShowDone", false);
  const filters = useTaskFilters(tasks.data ?? []);
  const own = (tasks.data ?? []).filter((t) => t.assignee_id === userId);
  const mine = own.filter((t) => filters.passes(t, false));
  const toReview = mine.filter((t) => isToReview(t, userId));
  const waiting = loadingState([tasks]);

  return (
    <>
      <TasksHead
        views={views}
        about={!waiting && <Summary tasks={own} userId={userId} />}
        tools={
          <>
            {filters.controls}
            <div className="group-by" role="group" aria-label="Group by">
              <span className="muted">Group by</span>
              {(["due", "projects"] as const).map((a) => (
                <button key={a} type="button" aria-pressed={arrange === a} onClick={() => setArrange(a)}>
                  {a === "due" ? "Due date" : "Project"}
                </button>
              ))}
            </div>
          </>
        }
      />
      {waiting ?? (
        <div className="my-tasks">
          {mine.length === 0 && (
            <p className="card empty">
              {own.length ? "None of your tasks match these filters." : addsTasks ? "No tasks for you. Add one, or give one to someone else." : "No tasks for you yet."}
            </p>
          )}
          {arrange === "projects" ? (
            <ByProject tasks={mine} />
          ) : (
            <>
              {toReview.length > 0 && <TaskGroup name="review" title="Waiting for your review" tasks={toReview} row={row} />}
              {groupTasks(mine.filter((t) => t.status !== "done" && !isToReview(t, userId))).map(
                ({ group, tasks: inGroup }) =>
                  inGroup.length > 0 && <TaskGroup key={group} name={group} title={DUE_GROUPS[group]} tasks={inGroup} row={row} shorten={group === "later" || group === "none"} />,
              )}
            </>
          )}
          <CompletedGroup tasks={mine.filter((t) => t.status === "done")} shown={showDone} toggle={() => setShowDone(!showDone)} row={row} />
        </div>
      )}
    </>
  );
}

// The open ones by project, A to Z, then those in none.
function ByProject({ tasks }: { tasks: Task[] }) {
  const opensProjects = useOpensProjects();
  const open = tasks.filter((t) => t.status !== "done");
  const projects = [...new Map(open.filter((t) => t.project_id && t.project).map((t) => [t.project_id!, t.project!.name])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1]),
  );
  const loose = open.filter((t) => !t.project_id);
  const inProject = (t: Task) => <TaskRow key={t.id} task={t} project={false} />;
  return (
    <>
      {projects.map(([id, name]) => (
        <TaskGroup key={id} name="project" title={opensProjects ? <Link to={`/projects/${id}`}>{name}</Link> : name} tasks={open.filter((t) => t.project_id === id)} row={inProject} />
      ))}
      {loose.length > 0 && <TaskGroup name="loose" title={projects.length ? "No project" : "Your tasks"} tasks={loose} row={inProject} />}
    </>
  );
}
