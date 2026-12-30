// Version folders and folder names. Plain TypeScript, used by the design-files function and by the app.

// "V3", "v3", "V 3", "V3 final" and "V3_logo" are version 3; "V3D" and "Vector" aren't versions.
export function versionNumber(name: string): number | null {
  const found = /^v[ ._-]?(\d{1,4})(?![a-z0-9])/i.exec(name.trim());
  return found ? Number(found[1]) : null;
}

// The next version's folder: one more than the highest there, whatever is missing in between. A version whose folder was
// deleted gives its number back, unless it was approved: the history would name two approved designs alike.
export const nextVersion = (names: string[]) => `V${Math.max(0, ...names.map((n) => versionNumber(n) ?? 0)) + 1}`;

// Whether a version takes no more changes, from its reviews' statuses. One that needs changes can be updated and sent
// again while it's the latest; after that, changes belong in the version that followed it.
export const versionClosed = (statuses: string[], latest: boolean) =>
  statuses.some((s) => s === "in_review" || s === "approved") || (statuses.includes("changes_requested") && !latest);

// Whether a version is still exactly what was sent for a review.
export const sameFiles = (sent: { id: string; name: string; tag: string }[], now: { id: string; name: string; tag: string }[]) =>
  sent.length === now.length && now.every((f) => sent.some((s) => s.id === f.id && s.name === f.name && s.tag === f.tag));

// Why a folder can't be deleted, or null when it can. statuses: of the reviews whose version is in it, or holds it.
export function folderKept(name: string, holds: { statuses: string[]; anotherTasks: boolean; approvedFolder: boolean }): string | null {
  if (holds.statuses.includes("approved")) return `${name} is or holds part of an approved design, so it can't be deleted here.`;
  if (holds.statuses.includes("in_review")) return `${name} is or holds part of a design in review: decide on it, or withdraw it, first.`;
  if (holds.anotherTasks) return `${name} holds another task's design, so it can't be deleted here.`;
  if (holds.approvedFolder) return `${name} holds a folder approved for a Designer, so it can't be deleted here.`;
  return null;
}

// Why OneDrive wouldn't take a name for a folder, or null when it would.
export function nameProblem(name: string): string | null {
  const n = name.trim();
  if (!n) return "Give the folder a name.";
  if (n.length > 120) return "That name is too long: 120 characters at most.";
  // eslint-disable-next-line no-control-regex
  if (/["*:<>?/\\|\u0000-\u001f]/.test(n)) return 'A folder\'s name can\'t have any of these: " * : < > ? / \\ |';
  if (/^\.|\.$|^~\$/.test(n) || /_vti_/i.test(n)) return "A folder's name can't start or end with a full stop, or start with ~$.";
  if (/^(con|prn|aux|nul|com\d|lpt\d|desktop\.ini|\.lock|forms)$/i.test(n)) return `OneDrive doesn't allow a folder called "${n}".`;
  return null;
}

// The folders in what someone typed for a new one: "OUTRIGGER/2027_1_OUTRIGGER" is a folder in a folder.
export const foldersInPath = (typed: string) =>
  typed
    .split(/[/\\]/)
    .map((part) => part.trim())
    .filter(Boolean);

// Why a task's new folder, or folders, can't be made from what was typed, or null when they can.
export function pathProblem(typed: string): string | null {
  const parts = foldersInPath(typed);
  if (!parts.length) return nameProblem("");
  if (parts.length > 5) return "That's too many folders inside each other: 5 at most.";
  const version = parts.find((part) => versionNumber(part) !== null);
  if (version) return `Name it after the design, not ${version}: the versions, V1, V2…, go inside it.`;
  return parts.map(nameProblem).find(Boolean) ?? null;
}
