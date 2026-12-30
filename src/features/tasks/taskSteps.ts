import type { Step } from "../../components/StepLine";
import type { DesignReview, DesignSend, Task } from "../../data/queries";
import { formatDate } from "../../lib/format";

// A task's steps, for the line at the top of its page. An everyday task is to do, in progress or done; a design task
// follows its design, from its Designer to the order it's for.

const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

// assignee: who has it, as the page names them. sends: null for those who can't see where designs went.
type About = { assignee: string | null; decides: boolean; reviews?: DesignReview[]; sends?: DesignSend[] | null };

export function taskSteps(task: Pick<Task, "status" | "created_at" | "completed_at" | "design">, about: About): Step[] {
  return task.design ? designSteps(task, task.design, about) : plainSteps(task, about);
}

function plainSteps(task: Pick<Task, "status" | "created_at" | "completed_at">, { assignee }: About): Step[] {
  const at = task.status === "done" ? 3 : task.status === "in_progress" ? 1 : 0;
  const state = (n: number): Step["state"] => (n < at ? "done" : n === at ? "current" : "later");
  const nobody = !assignee && at < 3;
  return [
    { key: "todo", label: "To do", state: state(0), note: nobody && at === 0 ? "Nobody has it yet" : formatDate(task.created_at), waits: nobody && at === 0 },
    { key: "in_progress", label: "In progress", state: state(1), note: at === 1 ? (assignee ? `With ${assignee}` : "Nobody has it") : undefined, waits: nobody && at === 1 },
    { key: "done", label: "Done", state: state(2), note: task.completed_at && at === 3 ? formatDate(task.completed_at) : undefined },
  ];
}

function designSteps(task: Pick<Task, "status" | "created_at" | "completed_at">, design: NonNullable<Task["design"]>, { assignee, decides, reviews, sends }: About): Step[] {
  const latest = reviews?.find((r) => r.status !== "withdrawn");
  const version = latest?.version_name;
  const asked = reviews?.filter((r) => r.status === "changes_requested").length ?? 0;
  const approved = design.state === "approved";
  const given: Step = design.designer_id
    ? { key: "given", label: `Given to ${design.designer_name ?? "the Designer"}`, state: "done", note: formatDate(task.created_at) }
    : { key: "given", label: "Given to a Designer", state: "current", note: "No Designer yet", waits: true };

  // An admin can close one without an approved design.
  if (task.status === "done" && !approved)
    return [
      { ...given, state: "done", waits: false },
      { key: "designing", label: "Designing", state: "done" },
      { key: "closed", label: "Closed", state: "done", note: `Without an approved design${task.completed_at ? `, ${formatDate(task.completed_at)}` : ""}` },
    ];

  const reviewing = design.state === "in_review";
  const past = reviewing || approved;
  const back = design.state === "changes_requested";
  const designing: Step = {
    key: "designing",
    label: "Designing",
    state: past ? "done" : design.designer_id ? "current" : "later",
    ...(past
      ? { note: asked ? `Changes asked ${times(asked)}` : undefined }
      : back
        ? { note: `Changes asked for${version ? ` on ${version}` : ""}`, waits: true }
        : design.designer_id && !design.folder_id
          ? { note: "Needs a folder", waits: true }
          : {}),
  };
  const review: Step = {
    key: "review",
    label: "In review",
    state: approved ? "done" : reviewing ? "current" : "later",
    note: !latest
      ? undefined
      : reviewing
        ? `${version} ${decides ? "to review" : `with ${assignee ?? "MARGEN"}`}, sent ${formatDate(latest.sent_at)}`
        : approved
          ? `${version}, sent ${formatDate(latest.sent_at)}`
          : undefined,
    waits: reviewing,
  };
  const steps: Step[] = [
    given,
    designing,
    review,
    { key: "approved", label: "Approved", state: approved ? "done" : "later", note: approved && latest ? `${version} by ${latest.decided_by_name ?? "MARGEN"}, ${formatDate(latest.decided_at ?? latest.sent_at)}` : undefined },
  ];
  // Left out for those who can't see it, and once someone said it isn't for an order.
  if (sends === null) return steps;
  const made = (sends ?? []).filter((s) => s.review_id === latest?.id);
  const sent = made.find((s) => s.order_name);
  if (made.length && !sent) return steps;
  steps.push({
    key: "sent",
    label: "Sent to an order",
    state: approved && sent ? "done" : approved ? "current" : "later",
    note: approved && sent ? sent.order_name! : approved && sends ? "Not sent yet" : undefined,
    waits: approved && Boolean(sends) && !sent,
  });
  return steps;
}
