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
const HISTORY_ACTIONS: Record<string, string> = { created: "Added", updated: "Changed", deleted: "Deleted" };

export function historyValue(field: string, value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.join(", ") : "None";
  if (value == null || value === "") return "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (field === "status") return STATUS_LABELS[value as string] ?? String(value);
  if (field === "date_of_birth") return formatDay(String(value));
  return String(value);
}

const Arrow = () => <span className="muted">→</span>;

// The history keeps only whether there was a photo before and after, not the photos.
const photoChange = ({ from, to }: { from?: unknown; to?: unknown }) => (!to ? "Photo removed" : from ? "Photo replaced" : "Photo added");

// Every change to the athlete, newest first, with who made it. Written by a database trigger, so changes from the
// athlete's own account and from imports show too ("System" when no one was signed in).
export function AthleteHistory({ athleteId }: { athleteId: string }) {
  const events = useAthleteHistory(athleteId);
  const own = events.data ?? [];
  return (
    <>
      <h2>
        Athlete history <Count n={own.length} />
      </h2>
      {own.length ? (
        <ol className="notes-list">
          {own.map((e) => {
            const fields = Object.keys(HISTORY_FIELDS).filter((field) => field in e.changes);
            return (
              <li key={e.id} className="note audit-event">
                <div className="note-meta">
                  <DateTime value={e.changed_at} />
                  <span className="note-author">{e.changed_by_name ?? e.author?.email ?? "System"}</span>
                </div>
                <p className="note-body strong">{e.changes.photo ? photoChange(e.changes.photo) : (HISTORY_ACTIONS[e.action] ?? e.action)}</p>
                {fields.length > 0 && (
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
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="empty">{events.isPending ? "Loading…" : "No changes recorded yet."}</p>
      )}
    </>
  );
}
