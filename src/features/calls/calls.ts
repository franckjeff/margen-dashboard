// What a call's status reads as.
export const CALL_STATUSES: Record<string, string> = { scheduled: "Scheduled", done: "Done", cancelled: "Cancelled" };

const pad = (n: number) => String(n).padStart(2, "0");

// A stored time as a date-and-time input's value (YYYY-MM-DDTHH:MM), in the user's own time zone.
export function toLocalInput(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// A date-and-time input's value, read in the user's own time zone, as the time to store.
export const fromLocalInput = (value: string) => new Date(value).toISOString();
