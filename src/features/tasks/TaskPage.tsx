import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { RecordHistory } from "../../components/RecordHistory";
import { RichText } from "../../components/RichText";
import { BackLink, Dash, StatusSelect } from "../../components/ui";
import { expectRows, useDbAction, useDeleteRecord } from "../../data/mutations";
import { type Task, useNotesAbout } from "../../data/queries";
import { TASK_STATUSES } from "../../lib/constants";
import { formatDate, formatDateTime, formatDay, plural } from "../../lib/format";
import { deleteMessage } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { LabelTags } from "../labels/labels";
import { DesignFiles } from "../designs/DesignFiles";
import { CloseWithoutApproval } from "../designs/DesignReview";
import { NotesSection } from "../notes/NotesSection";
import { DesignBadge, TaskBadge } from "./TaskBadge";
import { TaskForm } from "./TaskForm";
import { DueDate, useToggleDone } from "./TaskTick";
import { OPEN_STATUSES, finishedByApproval, useChangesTask, useManagesTask, useOpensProjects } from "./taskRights";
import { ownerName, taskPath } from "./tasks";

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

export function TaskPage({ task, editing }: { task: Task; editing: boolean }) {
  const opensProjects = useOpensProjects();
  const navigate = useNavigate();
  const ask = useConfirm();
  const { role, userId } = useSignedIn();
  const isAdmin = useManagesTask()(task);
  const canChange = useChangesTask()(task);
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
  const assignee = task.assignee_id === userId ? "You" : (ownerName(task) ?? "Nobody yet");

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
            <span className="muted">#{task.number}</span> {task.title} <TaskBadge status={task.status} /> <DesignBadge task={task} />
          </h1>
          <LabelTags links={task.labels} />
          <p className="muted">
            {[`For ${assignee === "You" ? "you" : assignee}`, task.due_date && `due ${formatDay(task.due_date)}`].filter(Boolean).join(", ")}
          </p>
        </div>
        <CopyTaskLink task={task} />
        {canChange && (
          <>
            {/* A design task is done once its design is approved, in Design files below. */}
            {!byApproval && (
              <button type="button" className="primary step-button" disabled={toggle.isPending} onClick={() => toggle.mutate(task)}>
                {task.status === "done" ? "Reopen" : "Mark done"}
              </button>
            )}
            {byApproval && task.status !== "done" && role === "admin" && task.design?.state !== "in_review" && <CloseWithoutApproval task={task} />}
            {!(byApproval && task.status === "done") && (
              <StatusSelect name="Task status" value={task.status} labels={byApproval ? OPEN_STATUSES : TASK_STATUSES} disabled={setStatus.isPending} onChange={(v) => setStatus.mutate(v)} />
            )}
          </>
        )}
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
        {task.design && !(task.status === "done" && !task.design.folder_id) && <DesignFiles task={task} />}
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
