import { useState } from "react";
import { Count, DateTime } from "../../components/ui";
import { useAthleteHistory } from "../../data/queries";
import { formatDay } from "../../lib/format";
import { STATUS_LABELS } from "./athleteFields";

// Fields the athlete_events trigger records, in the order they're listed.
const HISTORY_FIELDS: Record<string, string> = {
  first_name: "First name",
  last_name: "Last name",
  email: "Email",
  phone: "Phone",
  whatsapp: "On WhatsApp",
  address_line1: "Address line 1",
  address_line2: "Address line 2",
  city: "City",
  postal_code: "Postal code",
  state: "State / region",
  country: "Country",
  // Before athletes' details moved to their contact, the address was one text.
  delivery_address: "Delivery address",
  date_of_birth: "Date of birth",
  disciplines: "Disciplines",
  status: "Status",
  social_handle: "Social handle",
  top_size: "Top size",
  bottom_size: "Bottom size",
  jersey_name: "Name on jersey",
  jersey_colors: "Jersey colors",
  clubs: "Clubs",
  sponsors: "Sponsors",
};
export function historyValue(field: string, value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.join(", ") : "None";
  if (value == null || value === "") return "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (field === "status") return STATUS_LABELS[value as string] ?? String(value);
  if (field === "date_of_birth") return formatDay(String(value));
  return String(value);
}

const Arrow = () => <span className="muted">→</span>;

// How many show before Show all.
const FIRST = 6;

type Changes = Record<string, { from?: unknown; to?: unknown; deleted?: unknown }>;

// What happened, as a sentence after the person's name, and whether it already tells the change. One short change is told
// in full: "changed the top size from M to L". The history keeps only whether there was a photo before and after.
export function athleteSentence({ action, changes }: { action: string; changes: Changes }): { text: string; told: boolean } {
  if (action === "created") return { text: "added the athlete", told: false };
  if (action === "deleted") return { text: "deleted the athlete", told: false };
  if (changes.photo) return { text: !changes.photo.to ? "removed the photo" : changes.photo.from ? "replaced the photo" : "added a photo", told: false };
  if (changes.event) {
    const { from, to, deleted } = changes.event;
    return { text: to ? `added the event ${String(to)}` : `${deleted ? "deleted" : "removed"} the event ${String(from)}`, told: true };
  }
  const fields = Object.keys(HISTORY_FIELDS).filter((f) => f in changes);
  if (fields.length !== 1 || fields[0] === "whatsapp") return { text: "changed the athlete's details", told: false };
  const label = HISTORY_FIELDS[fields[0]].toLowerCase();
  const [from, to] = [changes[fields[0]].from, changes[fields[0]].to].map((v) => historyValue(fields[0], v));
  if (/\n/.test(from + to) || from.length + to.length > 80) return { text: `changed the ${label}`, told: false };
  if (from === "None") return { text: `set the ${label} to ${to}`, told: true };
  if (to === "None") return { text: `removed the ${label}, ${from}`, told: true };
  return { text: `changed the ${label} from ${from} to ${to}`, told: true };
}

// Every change to the athlete, newest first, as sentences. Written by a database trigger, so changes from the athlete's
// own account and from imports show too ("System" when no one was signed in).
export function AthleteHistory({ athleteId }: { athleteId: string }) {
  const events = useAthleteHistory(athleteId);
  const own = events.data ?? [];
  const [all, setAll] = useState(false);
  return (
    <>
      <h2>
        History {!events.isPending && <Count n={own.length} />}
      </h2>
      {own.length ? (
        <ol className="history-list">
          {(all ? own : own.slice(0, FIRST)).map((e) => {
            const { text, told } = athleteSentence(e);
            const fields = told ? [] : Object.keys(HISTORY_FIELDS).filter((field) => field in e.changes);
            const list = (
              <ul className="audit-changes">
                {fields.map((field) => {
                  const { from, to } = e.changes[field];
                  return (
                    <li key={field}>
                      <span className="muted">{HISTORY_FIELDS[field]}:</span>{" "}
                      {e.action === "created" ? (
                        historyValue(field, to)
                      ) : (
                        <>
                          <span className="pre-line">{historyValue(field, from)}</span> <Arrow />{" "}
                          <span className="pre-line">{historyValue(field, to)}</span>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            );
            return (
              <li key={e.id}>
                <p>
                  <span className="strong">{e.changed_by_name ?? e.author?.email ?? "System"}</span> {text}
                </p>
                <p className="muted small">
                  <DateTime value={e.changed_at} />
                </p>
                {fields.length > 0 &&
                  (e.action === "created" ? (
                    <details>
                      <summary>What it started with</summary>
                      {list}
                    </details>
                  ) : (
                    list
                  ))}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">{events.isPending ? "Loading…" : "No changes recorded yet."}</p>
      )}
      {!all && own.length > FIRST && (
        <button type="button" className="link-button" onClick={() => setAll(true)}>
          Show all {own.length}
        </button>
      )}
    </>
  );
}
