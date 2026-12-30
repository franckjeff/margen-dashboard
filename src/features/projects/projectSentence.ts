import type { HistoryChanges } from "../../components/SentenceHistory";
import { PROJECT_STATUSES } from "../../lib/constants";

// What happened to a project, after the person's name: "added the task Book the photographer".
export function projectSentence({ action, changes }: { action: string; changes: HistoryChanges }): string {
  if (action === "created") return "started the project";
  const said: string[] = [];
  for (const [field, name] of [["task", "the task "], ["call", "the call "], ["delegate", ""]] as const) {
    const change = changes[field];
    if (!change) continue;
    const as = field === "delegate" ? " as a Delegate Admin" : "";
    said.push(change.to ? `added ${name}${String(change.to)}${as}` : `removed ${name}${String(change.from ?? "")}${as}`);
  }
  if (changes.owner) said.push(changes.owner.to ? `gave it to ${String(changes.owner.to)}` : "took its owner off");
  if (changes.admins_only) said.push(changes.admins_only.to ? "made it Admins only" : "opened it to everyone in it");
  if (changes.status) said.push(changes.status.to === "done" ? "marked it done" : changes.status.to === "archived" ? "archived it" : `moved it to ${PROJECT_STATUSES[String(changes.status.to)] ?? String(changes.status.to)}`);
  return said.length ? said.join(" and ") : "changed the project";
}
