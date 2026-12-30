import { TASK_STATUSES } from "../../lib/constants";

type Event = { action: string; changes: Record<string, { from?: unknown; to?: unknown }> };

// What the design's own history lines say, turned to follow a name: "V1 approved" reads "approved V1". A line in other
// words shows as it is.
const DESIGN: [RegExp, string][] = [
  [/^(.+) sent for review to (.+)$/, "sent $1 for review to $2"],
  [/^(.+) sent to order (.+)$/, "sent $1 to order $2"],
  [/^(.+) taken back from review$/, "took $1 back from review"],
  [/^(.+) approved$/, "approved $1"],
  [/^(.+) started$/, "started $1"],
  [/^Folder (.+) deleted(, with .+)?$/, "deleted the folder $1$2"],
  [/^(.+) added to ([^/]+)$/, "added $1 to $2"],
  [/^(.+) isn't linked to an order$/, "said $1 isn't for an order"],
  [/^Closed without an approved design: (.+)$/s, "closed it without an approved design: $1"],
];
export function designSentence(text: string) {
  const known = DESIGN.find(([pattern]) => pattern.test(text));
  return known ? text.replace(known[0], known[1]) : `changed the design: ${text}`;
}

// What happened to a task, after the person's name: "gave it to Candace and started it".
export function taskSentences({ action, changes }: Event): string {
  if (action === "created") return changes.assignee?.to ? `added it, for ${String(changes.assignee.to)}` : "added it";
  const said: string[] = [];
  if (changes.design) said.push(designSentence(String(changes.design.to ?? "")));
  if (changes.assignee) said.push(changes.assignee.to ? `gave it to ${String(changes.assignee.to)}` : `took it from ${String(changes.assignee.from ?? "its owner")}`);
  if (changes.status) {
    const { from, to } = changes.status;
    said.push(to === "done" ? "marked it done" : from === "done" ? `reopened it as ${TASK_STATUSES[String(to)] ?? String(to)}` : to === "in_progress" ? "started it" : `moved it back to ${TASK_STATUSES[String(to)] ?? String(to)}`);
  }
  return said.length ? said.join(" and ") : "changed the task";
}
