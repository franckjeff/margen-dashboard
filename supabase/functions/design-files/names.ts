// Version folders and folder names. Plain TypeScript, used by the design-files function and by the app.

// "V3", "v3", "V 3", "V3 final" and "V3_logo" are version 3; "V3D" and "Vector" aren't versions.
export function versionNumber(name: string): number | null {
  const found = /^v[ ._-]?(\d{1,4})(?![a-z0-9])/i.exec(name.trim());
  return found ? Number(found[1]) : null;
}

// The next version's folder: one more than the highest there, whatever is missing in between.
export const nextVersion = (names: string[]) => `V${Math.max(0, ...names.map((n) => versionNumber(n) ?? 0)) + 1}`;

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
