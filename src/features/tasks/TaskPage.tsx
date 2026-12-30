import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { CopyLink } from "../../components/CopyLink";
import { Dialog } from "../../components/Dialog";
import { StepLine, daysAway, formatLongDay } from "../../components/StepLine";
import { BackLink, StatusSelect } from "../../components/ui";
import { expectRows, useDbAction, useDeleteRecord } from "../../data/mutations";
import { type Task, useDesignReviews, useDesignSends, useNotesAbout } from "../../data/queries";
import { TASK_STATUSES } from "../../lib/constants";
import { formatDate, plural } from "../../lib/format";
import { deleteMessage } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { LabelTags } from "../labels/labels";
import { DesignFiles } from "../designs/DesignFiles";
import { CloseWithoutApproval, ReviewDecision, useDecides } from "../designs/DesignReview";
import { NotesSection } from "../notes/NotesSection";
import { TaskForm } from "./TaskForm";
import { TaskHistory } from "./TaskHistory";
import { dueIn, useToggleDone } from "./TaskTick";
import { TaskDescription, isLongDescription } from "./taskFiles";
import { OPEN_STATUSES, finishedByApproval, useAddsTasks, useChangesTask, useManagesTask, useOpensProjects } from "./taskRights";
import { taskSteps } from "./taskSteps";
import { isOverdue, ownerName, taskPath } from "./tasks";

// A design task's steps come from its reviews too.
function DesignSteps({ task, assignee }: { task: Task; assignee: string | null }) {
  const { role } = useSignedIn();
  const decides = useDecides(task);
  const reviews = useDesignReviews(task.id).data;
  const sends = useDesignSends(task.id, role === "admin").data;
  return <StepLine steps={taskSteps(task, { assignee, decides, reviews, sends: role === "admin" ? sends : null })} />;
}

export function TaskPage({ task, editing }: { task: Task; editing: boolean }) {
  const opensProjects = useOpensProjects();
  const navigate = useNavigate();
  const ask = useConfirm();
  const { role, userId } = useSignedIn();
  const isAdmin = useManagesTask()(task);
  const canChange = useChangesTask()(task);
  const addsTasks = useAddsTasks();
  const remove = useDeleteRecord("tasks");
  const toggle = useToggleDone();
  const notes = useNotesAbout("task_id", task.id);
  const noteCount = notes.data?.length ?? 0;
  const label = `"${task.title}"`;
  const byApproval = finishedByApproval(task, role);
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
  const assignee = task.assignee_id === userId ? "you" : ownerName(task);
  const inReview = task.design?.state === "in_review" && task.status !== "done";
  const long = isLongDescription(task.description);
  const edit = (what: string) =>
    isAdmin && (
      <Link to={`${taskPath(task)}/edit`} aria-label={`Edit ${what}`}>
        Edit
      </Link>
    );
  const description = <TaskDescription task={task} edit={edit("description")} section={long} />;

  return (
    <div className="record-page task-page">
      {/* Back to the project it's in, where it was most likely added from; otherwise My tasks. */}
      {task.project_id && task.project && opensProjects ? (
        <BackLink to={`/projects/${task.project_id}`}>{task.project.name}</BackLink>
      ) : (
        <BackLink to="/tasks">Tasks</BackLink>
      )}
      <div className="page-head">
        <div className="title-block">
          <h1>
            <span className="muted">#{task.number}</span> {task.title}
          </h1>
          <div className="task-for">
            <span className="muted">
              {inReview ? (
                <>
                  Designed by <strong>{task.design!.designer_name ?? "the Designer"}</strong>, waiting for <strong>{assignee ?? "a review"}</strong>
                </>
              ) : (
                <>
                  For <strong>{assignee ?? "nobody yet"}</strong>
                </>
              )}
            </span>
            <LabelTags links={task.labels} />
          </div>
        </div>
        <div className="page-actions">
          {task.design && <ReviewDecision task={task} />}
          {canChange && (
            <>
              {/* A design task is done once its design is approved. */}
              {!byApproval && (
                <button type="button" className="primary step-button" disabled={toggle.isPending} onClick={() => toggle.mutate(task)}>
                  {task.status === "done" ? "Reopen" : "Mark done"}
                </button>
              )}
              {byApproval && task.status !== "done" && role === "admin" && !inReview && <CloseWithoutApproval task={task} />}
              {!(byApproval && (task.status === "done" || inReview)) && (
                <StatusSelect name="Task status" value={task.status} labels={byApproval ? OPEN_STATUSES : TASK_STATUSES} disabled={setStatus.isPending} onChange={(v) => setStatus.mutate(v)} />
              )}
            </>
          )}
          {addsTasks && (
            <Link to={`/tasks/new?clone=${task.number}`} className="button" title="Add a new task with the same details">
              Clone
            </Link>
          )}
          <CopyLink path={taskPath(task)} what={`task #${task.number}`} />
          {isAdmin && (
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
          )}
        </div>
      </div>

      <section className="card" aria-label="Progress and details">
        {task.design ? <DesignSteps task={task} assignee={assignee} /> : <StepLine steps={taskSteps(task, { assignee, decides: false })} />}
        <div className={long ? "record-facts two" : "record-facts"}>
          <div>
            <h3>Due</h3>
            {task.due_date ? (
              <>
                <p className="big-day">{formatLongDay(task.due_date)}</p>
                {task.status !== "done" && <p className={isOverdue(task) ? "overdue" : /^To/.test(daysAway(task.due_date)) ? "warn-text strong" : "muted"}>{dueIn(task.due_date)}</p>}
              </>
            ) : (
              <>
                <p className="big-day">No due date</p>
                {isAdmin && task.status !== "done" && (
                  <p>
                    <Link to={`${taskPath(task)}/edit`}>Set a date</Link>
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
              {detail(
                "Project",
                task.project && task.project_id ? opensProjects ? <Link to={`/projects/${task.project_id}`}>{task.project.name}</Link> : task.project.name : <span className="muted">None</span>,
              )}
              {(role === "admin" || task.order) &&
                detail("Order", task.order && task.order_id ? <Link to={`/customs/${task.order_id}`}>{task.order.margen_order_id}</Link> : <span className="muted">None</span>)}
              {detail("Created", [formatDate(task.created_at), task.created_by === userId ? "by you" : task.created_by_name && `by ${task.created_by_name}`].filter(Boolean).join(", "))}
              {task.completed_at && detail("Completed", formatDate(task.completed_at))}
            </dl>
          </div>
          {!long && description}
        </div>
      </section>

      {long && description}
      {task.design && !(task.status === "done" && !task.design.folder_id) && <DesignFiles task={task} />}
      <div className="record-row">
        <section className="card section">
          <NotesSection subject={{ task_id: task.id }} placeholder="Add a note: an update, a question, what's left to do…" />
        </section>
        <section className="card section">
          <TaskHistory taskId={task.id} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit task" onClose={() => navigate(taskPath(task))}>
          <TaskForm task={task} />
        </Dialog>
      )}
    </div>
  );
}
