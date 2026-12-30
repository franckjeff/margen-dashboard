// Talking to the business OneDrive through Microsoft Graph, for the design-files function. The order files' function
// (onedrive) has its own copy, so a change here can't reach order files.
export class Problem extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
export const env = (name: string) => Deno.env.get(name) ?? "";

let token: { value: string; until: number } | null = null;
async function graphToken() {
  if (token && token.until > Date.now() + 60_000) return token.value;
  const res = await fetch(`https://login.microsoftonline.com/${env("ONEDRIVE_TENANT_ID")}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: env("ONEDRIVE_CLIENT_ID"),
      client_secret: env("ONEDRIVE_CLIENT_SECRET"),
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Problem(502, "OneDrive didn't accept the app's keys. An admin needs to set them again.");
  token = { value: body.access_token, until: Date.now() + Number(body.expires_in ?? 3000) * 1000 };
  return token.value;
}
export async function graph(path: string, init: RequestInit = {}) {
  const url = path.startsWith("https://graph.microsoft.com/") ? path : `https://graph.microsoft.com/v1.0${path}`;
  return fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${await graphToken()}`, "Content-Type": "application/json", ...init.headers },
  });
}
export const said = (status: number) => new Problem(502, `OneDrive said no (${status}). Try again in a moment.`);
export const drive = () => `/drives/${env("ONEDRIVE_DRIVE_ID")}`;

export type Item = {
  id: string;
  name: string;
  size?: number;
  cTag?: string;
  root?: unknown;
  folder?: { childCount?: number };
  file?: { mimeType?: string };
  // A shortcut to something in another OneDrive or library.
  remoteItem?: unknown;
  webUrl?: string;
  lastModifiedDateTime?: string;
  lastModifiedBy?: { user?: { displayName?: string } };
  parentReference?: { id?: string; path?: string };
  thumbnails?: { medium?: { url?: string }; large?: { url?: string } }[];
  "@microsoft.graph.downloadUrl"?: string;
};

// OneDrive's ids are letters, digits, ! - and _: anything else could reach another address.
const ID = /^[A-Za-z0-9!_-]{6,200}$/;
export function cleanId(value: unknown, what = "folder"): string {
  const id = String(value ?? "");
  if (!ID.test(id)) throw new Problem(400, `Say which ${what}.`);
  return id;
}
const FIELDS = "id,name,size,cTag,root,file,folder,remoteItem,webUrl,lastModifiedDateTime,lastModifiedBy,parentReference";

export async function itemById(id: string): Promise<Item | null> {
  const res = await graph(`${drive()}/items/${id}?$select=${FIELDS}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw said(res.status);
  return res.json();
}
export async function itemAtTop(parts: string[]): Promise<Item | null> {
  const res = await graph(`${drive()}/root:/${parts.map(encodeURIComponent).join("/")}?$select=${FIELDS}`);
  if (res.status === 404) return null;
  if (!res.ok) throw said(res.status);
  return res.json();
}

// Everything in a folder, however much there is. pictures: with links to small previews, for files that have one.
export async function childrenOf(id: string, pictures = false): Promise<Item[]> {
  const items: Item[] = [];
  let next: string | null = `${drive()}/items/${id}/children?$top=200&$select=${FIELDS}${pictures ? "&$expand=thumbnails($select=medium,large)" : ""}`;
  while (next && items.length < 10_000) {
    const res: Response = await graph(next);
    if (res.status === 404) throw new Problem(404, "That folder isn't in OneDrive any more.");
    if (!res.ok) throw said(res.status);
    const page: { value: Item[]; "@odata.nextLink"?: string } = await res.json();
    items.push(...page.value.filter((i) => !i.remoteItem));
    next = page["@odata.nextLink"] ?? null;
  }
  return items;
}

// The files in a folder and its subfolders, each with its subfolder's path in front of its name.
export async function filesUnder(id: string, pictures = false, before = "", depth = 0): Promise<Item[]> {
  const items = await childrenOf(id, pictures);
  const files = items.filter((i) => i.file).map((i) => ({ ...i, name: before + i.name }));
  if (depth >= 4) return files;
  const inside = await Promise.all(items.filter((i) => i.folder).map((i) => filesUnder(i.id, pictures, `${before}${i.name}/`, depth + 1)));
  return [...files, ...inside.flat()];
}

// Everything in a folder and its subfolders. Unlike filesUnder, it stops with a message rather than leave anything out.
export async function allUnder(id: string, depth = 0): Promise<Item[]> {
  if (depth > 8) throw new Problem(409, "That folder has too many folders inside each other to check. Delete the inner ones first.");
  const items = await childrenOf(id);
  const inside = await Promise.all(items.filter((i) => i.folder).map((i) => allUnder(i.id, depth + 1)));
  return [...items, ...inside.flat()];
}

// The folders from `rootId` down to an item, both included, by OneDrive's own ids: null when the item isn't inside it.
export async function trailTo(item: Item, rootId: string): Promise<Item[] | null> {
  const trail = [item];
  for (let up = 0; up < 25; up++) {
    const top = trail[0];
    if (top.id === rootId) return trail;
    if (top.root || top.remoteItem || !top.parentReference?.id) return null;
    const parent = await itemById(cleanId(top.parentReference.id));
    if (!parent) return null;
    trail.unshift(parent);
  }
  return null;
}

// A new folder; null when something there already has that name.
export async function makeFolder(parentId: string, name: string): Promise<Item | null> {
  const res = await graph(`${drive()}/items/${parentId}/children`, {
    method: "POST",
    body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
  });
  if (res.ok) return res.json();
  if (res.status === 409) return null;
  throw new Problem(502, `OneDrive couldn't make the folder "${name}" (${res.status}).`);
}

// The folder with this name in another, made if it isn't there.
export async function ensureFolder(parentId: string, name: string): Promise<Item> {
  const made = await makeFolder(parentId, name);
  if (made) return made;
  const found = (await childrenOf(parentId)).find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (found?.folder) return found;
  throw new Problem(409, `"${name}" is a file, not a folder, in OneDrive.`);
}

// Copies a file into a folder, keeping both when the name is taken, and waits for the copy. OneDrive makes copies in
// its own time and says how far it is at an address of its own, which takes no sign-in (nor must it be sent ours).
export async function copyFile(id: string, folderId: string, until: number): Promise<Item> {
  const res = await graph(`${drive()}/items/${id}/copy?@microsoft.graph.conflictBehavior=rename`, {
    method: "POST",
    body: JSON.stringify({ parentReference: { driveId: env("ONEDRIVE_DRIVE_ID"), id: folderId } }),
  });
  const progress = res.headers.get("Location");
  if (res.status !== 202 || !progress) throw said(res.status);
  for (let wait = 500; Date.now() < until; wait = Math.min(wait * 1.5, 4000)) {
    await new Promise((r) => setTimeout(r, wait));
    const now = await fetch(progress);
    const at = await now.json().catch(() => ({}));
    if (at.status === "failed") throw new Problem(502, "OneDrive couldn't copy it.");
    if (at.status === "completed" && at.resourceId) {
      const copy = await itemById(cleanId(at.resourceId, "file"));
      if (copy) return copy;
    }
  }
  throw new Problem(504, "OneDrive is still copying it: look on the order in a few minutes before sending it again.");
}
