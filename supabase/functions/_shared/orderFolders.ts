// Where order folders live in OneDrive. Plain TypeScript, used by the onedrive and design-files functions and by the app.
//
// An order's folder is in a client's (CLIENTS/USA/LANAKILA), or in an event's (ORDERS_EVENT/HANO HANO), beside CLIENTS.
// The database keeps "USA/LANAKILA" for the first, and "ORDERS_EVENT/HANO HANO" for the second.
export const EVENTS = "ORDERS_EVENT";

// "\USA\LANAKILA\", as typed or pasted from Explorer, is ["USA", "LANAKILA"]; a leading CLIENTS is dropped.
export function folderParts(typed: string): string[] {
  const parts = typed
    .split(/[\\/]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1 && parts[0].toUpperCase() === "CLIENTS") parts.shift();
  if (parts[0]?.toUpperCase() === EVENTS) parts[0] = EVENTS;
  return parts;
}

export const isEventPath = (path: string) => folderParts(path)[0] === EVENTS;

// Why an order's folder can't be made there, or null when it can.
export function folderProblem(path: string): string | null {
  const parts = folderParts(path);
  if (!parts.length) return `Say which folder, e.g. USA/LANAKILA for a client or ${EVENTS}/HANO HANO for an event.`;
  if (parts.length === 1)
    return parts[0] === EVENTS ? `Add the event's folder, e.g. ${EVENTS}/HANO HANO.` : `Add the client's folder after ${parts[0]}, e.g. ${parts[0]}/LANAKILA.`;
  return null;
}

// The one folder in an order's MARGEN Files that its factory and club never see: the items' spreadsheets go there, as
// they may hold prices, and admins can use it in OneDrive. path is a file's folder inside MARGEN Files.
export const PRIVATE_FOLDER = "MARGEN only";
export const isPrivate = (path: string) => path.split("/")[0].trim().toLowerCase() === PRIVATE_FOLDER.toLowerCase();

// "CLIENTS / USA / LANAKILA", as people read it.
export const folderLabel = (path: string) => [...(isEventPath(path) ? [] : ["CLIENTS"]), ...folderParts(path)].join(" / ");

// The events' folder, from the clients' (ONEDRIVE_ROOT): beside it, or inside it when that's at the drive's top (on TEST).
export function eventsRoot(clientsRoot: string): string[] {
  const root = clientsRoot.split("/").filter(Boolean);
  return [...(root.length > 1 ? root.slice(0, -1) : root), EVENTS];
}

// "Pasco Fighting Dragons" is ["PASCO", "FIGHTING", "DRAGON"]: accents, punctuation and plurals don't count.
const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’ʻ‘]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 ? w.replace(/S$/, "") : w));

// Whether a folder may be the client's under another name: the same words, or one name starts with the other.
export function closeName(client: string, folder: string): boolean {
  const [a, b] = [words(client), words(folder)];
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length > 0 && short.join("").length > 2 && short.every((w, i) => w === long[i]);
}
