import type { Note } from "../../data/queries";
import { fullName } from "../../lib/format";
import { bugPath } from "../bugs/bugs";
import { taskPath } from "../tasks/tasks";

// What a note is about, with a link: each note comes with the name of its record (see NOTE_COLUMNS).
// A factory user's own factory opens as My factory.
export function noteSubject(n: Note, role?: string) {
  if (n.contact_id) return { kind: "Contact", to: `/contacts/${n.contact_id}`, name: n.contact && fullName(n.contact) };
  if (n.organization_id) return { kind: "Organization", to: `/organizations/${n.organization_id}`, name: n.organization?.name };
  if (n.factory_id) return { kind: "Factory", to: role === "factory" ? "/my-factory" : `/factories/${n.factory_id}`, name: n.factory?.name };
  if (n.order_id) return { kind: "Order", to: `/customs/${n.order_id}`, name: n.order?.margen_order_id };
  if (n.lead_id) return { kind: "Lead", to: `/leads/${n.lead_id}`, name: n.lead && fullName(n.lead) };
  if (n.task_id) return { kind: "Task", to: n.task ? taskPath(n.task) : `/tasks/${n.task_id}`, name: n.task?.title };
  if (n.bug_report_id) return { kind: "Bug report", to: n.bug ? bugPath(n.bug) : `/bugs/${n.bug_report_id}`, name: n.bug?.title };
  if (n.project_id) return { kind: "Project", to: `/projects/${n.project_id}`, name: n.project?.name };
  if (n.social_post_id) return { kind: "Social post", to: `/social/${n.social_post_id}`, name: n.social?.title };
  return { kind: "Athlete", to: `/athletes/${n.athlete_id}`, name: n.athlete && fullName(n.athlete) };
}
