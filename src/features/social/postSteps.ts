import type { HistoryChanges } from "../../components/SentenceHistory";
import type { Step } from "../../components/StepLine";
import type { SocialPost } from "../../data/queries";
import { POST_STATUSES } from "../../lib/constants";
import { formatDate } from "../../lib/format";
import { notReady } from "./social";

// A post's steps, from draft to posted; null for an option that wasn't chosen.
export function postSteps(post: Pick<SocialPost, "status" | "type" | "files" | "posted_at">, { decides }: { decides: boolean }): Step[] | null {
  const { status } = post;
  if (status === "not_selected") return null;
  const at = { draft: 0, changes_requested: 0, pending: 1, approved: 2, scheduled: 3, posted: 4 }[status] ?? 0;
  const state = (i: number): Step["state"] => (i < at || status === "posted" ? "done" : i === at ? "current" : "later");
  return [
    {
      key: "draft",
      label: "Draft",
      state: state(0),
      note: at > 0 ? undefined : status === "changes_requested" ? "Changes asked for, see the notes" : notReady(post) ? "Being prepared" : "Ready to submit",
      waits: status === "changes_requested",
    },
    { key: "pending", label: "Approval", state: state(1), note: status === "pending" ? (decides ? "Waiting for you" : "Waiting for an admin") : undefined, waits: status === "pending" },
    { key: "approved", label: "Approved", state: state(2), note: status === "approved" ? "Schedule it, or post it" : undefined },
    { key: "scheduled", label: "Scheduled", state: state(3) },
    { key: "posted", label: "Posted", state: state(4), note: post.posted_at ? formatDate(post.posted_at) : undefined },
  ];
}

const MOVED: Record<string, string> = {
  pending: "submitted it for approval",
  changes_requested: "asked for changes",
  approved: "approved it",
  scheduled: "marked it scheduled",
  posted: "marked it posted",
  not_selected: "chose another option",
  draft: "brought it back to draft",
};

// What happened to a post, after the person's name.
export function postSentence({ action, changes }: { action: string; changes: HistoryChanges }): string {
  if (action === "created") return "added the post";
  if (!changes.status) return "changed the post";
  const { from, to } = changes.status;
  if (from === "scheduled" && to === "approved") return "took it off the schedule";
  return MOVED[String(to)] ?? `moved it to ${POST_STATUSES[String(to)] ?? String(to)}`;
}
