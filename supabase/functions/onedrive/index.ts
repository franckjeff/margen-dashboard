// Order files in the business OneDrive (see "Order files in OneDrive" in the README).
//
// Each order has its own folder, named after its Margen order ID, under the client's folder:
//   <ONEDRIVE_ROOT>/<orders.onedrive_path>/<order id>/MARGEN Files
//                                                    /Factory Files/Job sheet or PI
//                                                    /Factory Files/Artwork
// or under an event's, beside the clients' folder: ORDERS_EVENT/HANO HANO/<order id> (see _shared/orderFolders.ts),
// and the order page shows it in parts:
//   margen           MARGEN Files                    admins (add, delete), the order's factory and club (see), but only
//                                                    admins see its "MARGEN only" folder, which may hold prices
//   document         Factory Files/Job sheet or PI   admins (add, delete), the order's factory (see, add). Which of the
//                                                    two is its factory's (factories.order_document)
//   factory_artwork  Factory Files/Artwork           the same people
//   factory          the rest of Factory Files       the same people
// MARGEN approves one document, then the factory_artwork files (the approve_order_files database function, by the additions
// recorded here); an approved file can't be deleted. A factory doesn't see what was added for the order's factory before.
//
// JSON { action, ... }, from a signed-in user:
//   folders  { path }                     admins: the folders under ROOT/path, or ORDERS_EVENT/…, to pick a client's or event's from.
//   setup    { order_id, path }           admins: makes (or finds) the order's folders under ROOT/path, moving them
//                                         there if the order had them elsewhere, and saves where they are. The path
//                                         names a client's or event's folder, never just a country.
//   list     { order_id }                 the parts this user may see, with their files. For admins, an order without
//                                         a folder is linked to one already in OneDrive with its order ID's name (made
//                                         by hand, say); failing that, a client folder with its organization's name is
//                                         suggested (suggested_path), or those with a close name (close_paths).
//   upload   { order_id, part, name, size, private }  a one-off upload link into that part; the browser sends the file
//                                         straight to Microsoft, in pieces, so large artwork never passes through here.
//   download { order_id, item_id }        a short-lived download link, for a file in a part this user may see.
//   uploaded { order_id, part, item_id }  after an upload: records who added the file (order_file_events), which
//                                         emails the admins when a factory adds to Factory Files.
//   delete   { order_id, item_id }        admins: deletes a file (it goes to the OneDrive recycle bin), recorded too.
// The order is read as the user, so the access rules decide whether they may see it at all.
//
// It needs these secrets on the project (scripts/set-onedrive-secrets.mjs sets them): ONEDRIVE_TENANT_ID,
// ONEDRIVE_CLIENT_ID, ONEDRIVE_CLIENT_SECRET, ONEDRIVE_DRIVE_ID and ONEDRIVE_ROOT. They never reach the browser.
import { createClient } from "npm:@supabase/supabase-js@2";
import { closeName, EVENTS, eventsRoot, folderParts, folderProblem, isEventPath, isPrivate, PRIVATE_FOLDER } from "../_shared/orderFolders.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024; // 2 GB
const MAX_FILES = 500;
const MAX_DEPTH = 4;

type Role = "admin" | "factory" | "club";
type PartKey = "margen" | "document" | "factory_artwork" | "factory";
const DOCUMENTS: Record<string, string> = { job_sheet: "Job sheet", pi: "PI" };
// skip: the subfolders that are parts of their own. document's folder is one of DOCUMENTS (see pathOf).
const PARTS: Record<PartKey, { title: string; path: string[]; skip?: string[]; see: Role[]; add: Role[]; remove: Role[] }> = {
  margen: { title: "MARGEN Files", path: ["MARGEN Files"], see: ["admin", "factory", "club"], add: ["admin"], remove: ["admin"] },
  document: { title: "Job sheet or PI", path: ["Factory Files"], see: ["admin", "factory"], add: ["admin", "factory"], remove: ["admin"] },
  factory_artwork: { title: "Factory artwork", path: ["Factory Files", "Artwork"], see: ["admin", "factory"], add: ["admin", "factory"], remove: ["admin"] },
  factory: {
    title: "Other factory files",
    path: ["Factory Files"],
    skip: [...Object.values(DOCUMENTS), "Artwork"],
    see: ["admin", "factory"],
    add: ["admin", "factory"],
    remove: ["admin"],
  },
};
const PART_KEYS = Object.keys(PARTS) as PartKey[];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

class Problem extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// A name OneDrive accepts: none of \ / : * ? " < > |, no spaces or dots at the end.
const safeName = (name: string) =>
  // eslint-disable-next-line no-control-regex -- the control characters are what it takes out
  name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim().replace(/[. ]+$/, "").slice(0, 200) || "file";

// "USA\LANAKILA\" or "/USA/LANAKILA" both become "USA/LANAKILA"; anything that could leave the root is refused.
function cleanPath(path: unknown): string {
  const parts = folderParts(String(path ?? ""));
  if (parts.some((p) => p === "." || p === ".." || /[:*?"<>|]/.test(p)) || parts.join("/").length > 200)
    throw new Problem(400, 'A folder name can\'t hold : * ? " < > | or be "." or "..".');
  return parts.join("/");
}

const personName = (name?: string) => (name && name !== "SharePoint App" ? name : null);

// ---- Microsoft Graph, as the app ----
const env = (name: string) => Deno.env.get(name) ?? "";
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
async function graph(path: string, init: RequestInit = {}) {
  const url = path.startsWith("https://") ? path : `https://graph.microsoft.com/v1.0${path}`;
  return fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${await graphToken()}`, "Content-Type": "application/json", ...init.headers },
  });
}
async function graphJson(path: string, init: RequestInit = {}) {
  const res = await graph(path, init);
  if (!res.ok) throw new Problem(res.status === 404 ? 404 : 502, `OneDrive said no (${res.status}). Try again in a moment.`);
  return res.status === 204 ? {} : res.json();
}
const drive = () => `/drives/${env("ONEDRIVE_DRIVE_ID")}`;
const encodePath = (parts: string[]) => parts.map(encodeURIComponent).join("/");

type Item = {
  id: string;
  name: string;
  size?: number;
  folder?: unknown;
  file?: { mimeType?: string };
  webUrl?: string;
  lastModifiedDateTime?: string;
  lastModifiedBy?: { user?: { displayName?: string }; application?: { displayName?: string } };
  parentReference?: { id?: string; path?: string };
};

// The item at a path under a folder (or the drive's top), or null when there's nothing there.
async function itemAt(parentId: string | null, parts: string[]): Promise<Item | null> {
  const base = parentId ? `${drive()}/items/${parentId}` : `${drive()}/root`;
  const res = await graph(parts.length ? `${base}:/${encodePath(parts)}` : base);
  if (res.status === 404) return null;
  if (!res.ok) throw new Problem(502, `OneDrive said no (${res.status}). Try again in a moment.`);
  return res.json();
}
// A folder by name in a folder, made if it isn't there.
async function ensureFolder(parentId: string, name: string): Promise<Item> {
  const res = await graph(`${drive()}/items/${parentId}/children`, {
    method: "POST",
    body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
  });
  if (res.ok) return res.json();
  if (res.status === 409) {
    const found = await itemAt(parentId, [name]);
    if (found?.folder) return found;
    throw new Problem(409, `"${name}" is a file, not a folder, in OneDrive.`);
  }
  throw new Problem(502, `OneDrive couldn't make the folder "${name}" (${res.status}).`);
}
async function ensurePath(parentId: string, parts: string[]) {
  let folder = { id: parentId } as Item;
  for (const part of parts) folder = await ensureFolder(folder.id, part);
  return folder;
}
// Where a folder is: "USA/LANAKILA" under the clients' folder, "ORDERS_EVENT/HANO HANO" under the events'. Null elsewhere.
function pathUnderRoot(item: Item): string | null {
  const parent = item.parentReference?.path?.split("root:")[1];
  if (parent === undefined) return null;
  const full = [...decodeURIComponent(parent).split("/").filter(Boolean), item.name];
  const under = (root: string[]) =>
    full.length > root.length && root.every((r, i) => r.toLowerCase() === full[i].toLowerCase()) ? full.slice(root.length) : null;
  const inEvents = under(eventsRoot(env("ONEDRIVE_ROOT")));
  if (inEvents) return [EVENTS, ...inEvents].join("/");
  return under(env("ONEDRIVE_ROOT").split("/").filter(Boolean))?.join("/") ?? null;
}
// The folders under the clients' or events' folder named exactly this (in any case), with where each is. OneDrive's search
// can take a few minutes to see a folder just made.
async function foldersNamed(root: Item, name: string): Promise<{ item: Item; path: string }[]> {
  const res = await graph(`${drive()}/items/${root.id}/search(q='${encodeURIComponent(name.replace(/'/g, "''"))}')?$top=50&$select=id,name,folder`);
  if (!res.ok) return [];
  const page: { value: Item[] } = await res.json();
  const same = page.value.filter((i) => i.folder && i.name.toLowerCase() === name.toLowerCase()).slice(0, 5);
  const where = (id: string) => graphJson(`${drive()}/items/${encodeURIComponent(id)}?$select=id,name,parentReference`).then(pathUnderRoot);
  const found = await Promise.all(same.map(async (item) => ({ item, path: await where(item.id).catch(() => null) })));
  return found.filter((f): f is { item: Item; path: string } => f.path !== null);
}

async function rootFolder(): Promise<Item> {
  const root = await itemAt(null, env("ONEDRIVE_ROOT").split("/").filter(Boolean));
  if (!root) throw new Problem(503, "The OneDrive folder for order files isn't there any more.");
  return root;
}
// The events' folder, or null when there isn't one.
const eventsFolder = () => itemAt(null, eventsRoot(env("ONEDRIVE_ROOT"))).then((i) => (i?.folder ? i : null));
// Every folder in a folder.
async function foldersIn(id: string): Promise<Item[]> {
  const folders: Item[] = [];
  let next: string | null = `${drive()}/items/${id}/children?$top=500&$select=id,name,folder`;
  while (next) {
    const page: { value: Item[]; "@odata.nextLink"?: string } = await graphJson(next);
    folders.push(...page.value.filter((i) => i.folder));
    next = page["@odata.nextLink"] ?? null;
  }
  return folders;
}

// The files in the folder at a path under another, and in its subfolders, with each one's folder relative to it
// ("" at the top). Nothing when the folder isn't there. Subfolders are read at the same time.
const CHILDREN = "children?$top=200&$select=id,name,size,file,folder,webUrl,lastModifiedDateTime,lastModifiedBy";
async function filesIn(parentId: string, parts: string[], skipTop: string[] = []) {
  const files: (Item & { folderPath: string })[] = [];
  const walk = async (first: string, path: string[], depth: number) => {
    let next: string | null = first;
    while (next && files.length < MAX_FILES) {
      const res = await graph(next);
      if (res.status === 404 && depth === 0) return;
      if (!res.ok) throw new Problem(502, `OneDrive said no (${res.status}). Try again in a moment.`);
      const page: { value: Item[]; "@odata.nextLink"?: string } = await res.json();
      const subfolders: Promise<void>[] = [];
      for (const item of page.value) {
        if (item.folder) {
          if (depth === 0 && skipTop.includes(item.name)) continue;
          if (depth < MAX_DEPTH) subfolders.push(walk(`${drive()}/items/${item.id}/${CHILDREN}`, [...path, item.name], depth + 1));
        } else if (item.file && files.length < MAX_FILES) {
          files.push({ ...item, folderPath: path.join("/") });
        }
      }
      await Promise.all(subfolders);
      next = page["@odata.nextLink"] ?? null;
    }
  };
  await walk(`${drive()}/items/${parentId}:/${encodePath(parts)}:/${CHILDREN}`, [], 0);
  return files;
}

// The sign-in session a token belongs to (Supabase puts it in every access token).
function sessionOf(token: string): string | null {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(part + "=".repeat((4 - (part.length % 4)) % 4)));
    return typeof claims.session_id === "string" ? claims.session_id : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  if (!["ONEDRIVE_TENANT_ID", "ONEDRIVE_CLIENT_ID", "ONEDRIVE_CLIENT_SECRET", "ONEDRIVE_DRIVE_ID", "ONEDRIVE_ROOT"].every(env))
    return reply(503, { error: "Order files in OneDrive aren't set up yet." });

  const url = env("SUPABASE_URL");
  const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { autoRefreshToken: false, persistSession: false } });
  const jwt = req.headers.get("Authorization")?.replace(/^Bearer /i, "") ?? "";
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller.user) return reply(401, { error: "Sign in again, then try once more." });
  const asUser = createClient(url, env("SUPABASE_ANON_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: profile } = await admin.from("profiles").select("role, disabled_at").eq("id", caller.user.id).maybeSingle();
  const role = (profile && !profile.disabled_at && ["admin", "factory", "club"].includes(profile.role) ? profile.role : null) as Role | null;
  if (!role) return reply(403, { error: "Order files aren't open to your account." });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "The request wasn't readable." });
  }

  // An admin's View as (see the view-as function) only lists files, and only while it lasts.
  const sid = sessionOf(jwt);
  if (sid) {
    const { data: view } = await admin.from("view_as_sessions").select("expires_at, stopped_at").eq("session_id", sid).maybeSingle();
    if (view && (view.stopped_at || new Date(view.expires_at) <= new Date())) return reply(403, { error: "This View as has ended. Close this tab." });
    if (view && body.action !== "list") return reply(403, { error: "You're viewing as someone else, which is read only: files can't be opened or changed." });
  }

  try {
    const onlyAdmins = () => {
      if (role !== "admin") throw new Problem(403, "Only admins can do that.");
    };

    if (body.action === "folders") {
      onlyAdmins();
      const path = folderParts(cleanPath(body.path));
      const inEvents = path[0] === EVENTS;
      const [root, events] = await Promise.all([inEvents ? null : rootFolder(), inEvents || !path.length ? eventsFolder() : null]);
      const top = inEvents ? events : root;
      const below = inEvents ? path.slice(1) : path;
      const folder = top && below.length ? await itemAt(top.id, below) : top;
      if (!folder?.folder) return reply(200, { folders: [] });
      const names = (await foldersIn(folder.id)).map((i) => i.name).filter((n) => path.length || n.toUpperCase() !== EVENTS);
      names.sort((a, b) => a.localeCompare(b));
      return reply(200, { folders: events && !path.length ? [...names, EVENTS] : names });
    }

    // Everything else is about one order the user can see.
    const orderId = String(body.order_id ?? "");
    if (!UUID.test(orderId)) throw new Problem(400, "Say which order.");
    const { data: order } = await asUser
      .from("orders")
      .select("id, margen_order_id, organization_id, onedrive_path, onedrive_folder_id, factory_id, sent_to_factory_at, organization:organizations(name)")
      .eq("id", orderId)
      .maybeSingle();
    if (!order) throw new Problem(404, "That order isn't there, or isn't yours to see.");
    // What its factory sends: a job sheet or a PI. Null before it has a factory.
    const { data: factory } = order.factory_id
      ? await admin.from("factories").select("order_document").eq("id", order.factory_id).maybeSingle()
      : { data: null };
    const documentName = factory ? (DOCUMENTS[factory.order_document] ?? DOCUMENTS.pi) : null;
    // Where a part's new files go.
    const pathOf = (key: PartKey) => {
      if (key !== "document") return PARTS[key].path;
      if (!documentName) throw new Problem(409, "Send the order to a factory first.");
      return [...PARTS.document.path, documentName];
    };
    // A part's files. The document's are read from both folders: the order may have had a factory of the other kind.
    const partFiles = async (folderId: string, key: PartKey) => {
      if (key !== "document") return filesIn(folderId, PARTS[key].path, PARTS[key].skip);
      const lists = await Promise.all(Object.values(DOCUMENTS).map((name) => filesIn(folderId, [...PARTS.document.path, name])));
      return lists.flat();
    };
    const FACTORY_PARTS: PartKey[] = ["document", "factory_artwork", "factory"];

    // The order's own folder, if it has one that's still in OneDrive.
    const orderFolder = async () => {
      if (!order.onedrive_folder_id) return null;
      const res = await graph(`${drive()}/items/${encodeURIComponent(order.onedrive_folder_id)}?$select=id,name,folder,webUrl,parentReference`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Problem(502, `OneDrive said no (${res.status}). Try again in a moment.`);
      const item: Item = await res.json();
      return item.folder ? item : null;
    };
    const partsFor = (r: Role) => PART_KEYS.filter((k) => PARTS[k].see.includes(r));
    // Every file this user may see in the order, by id, with the part it's in. The parts are read at the same time:
    // one after another is seconds of waiting on OneDrive.
    const visibleFiles = async (folderId: string) => {
      const [lists, earlier] = await Promise.all([
        Promise.all(partsFor(role).map(async (key) => (await partFiles(folderId, key)).map((f) => ({ ...f, part: key })))),
        // The factory the order had before may have added its own, with its prices: this one doesn't see them.
        role === "factory" && order.sent_to_factory_at
          ? admin
              .from("order_file_events")
              .select("item_id")
              .eq("order_id", order.id)
              .eq("action", "added")
              .lt("changed_at", order.sent_to_factory_at)
              .then(({ data, error }) => {
                if (error) throw new Problem(500, "Couldn't check the order's files. Try again in a moment.");
                return new Set((data ?? []).map((e) => e.item_id as string));
              })
          : new Set<string>(),
      ]);
      const files = lists.flat().filter((f) => !(FACTORY_PARTS.includes(f.part) && earlier.has(f.id)) && (role === "admin" || f.part !== "margen" || !isPrivate(f.folderPath)));
      return new Map(files.map((f) => [f.id, f]));
    };

    // The folders inside an order's own. The document's needs its factory: before that, adding one makes it.
    const makeFolders = async (folderId: string) => {
      await Promise.all([ensurePath(folderId, PARTS.margen.path), ensurePath(folderId, PARTS.factory_artwork.path)]);
      if (documentName) await ensurePath(folderId, pathOf("document"));
    };

    // The organization remembers its client folder for its next orders, unless it already has a real one. An event's
    // folder isn't remembered: its next order may be for another event.
    const rememberPath = async (path: string) => {
      if (!order.organization_id || folderProblem(path) || isEventPath(path)) return;
      const { data } = await asUser.from("organizations").select("onedrive_path").eq("id", order.organization_id).maybeSingle();
      if (data && (!data.onedrive_path || folderProblem(data.onedrive_path)))
        await asUser.from("organizations").update({ onedrive_path: path }).eq("id", order.organization_id);
    };

    if (body.action === "setup") {
      onlyAdmins();
      const path = cleanPath(body.path);
      const problem = folderProblem(path);
      if (problem) throw new Problem(400, problem);
      const top = isEventPath(path) ? await eventsFolder() : await rootFolder();
      if (!top) throw new Problem(404, `There's no ${EVENTS} folder in OneDrive.`);
      const client = await ensurePath(top.id, isEventPath(path) ? path.split("/").slice(1) : path.split("/"));
      const name = safeName(order.margen_order_id ?? order.id);
      let folder = await orderFolder();
      if (folder && folder.parentReference?.id !== client.id) {
        // The order already has folders elsewhere: move them, files and all, unless the new place has one already.
        const existing = await itemAt(client.id, [name]);
        if (existing && existing.id !== folder.id)
          throw new Problem(409, `${path}/${name} is already in OneDrive. Move or rename one of the two folders there first.`);
        const moved = await graph(`${drive()}/items/${folder.id}`, {
          method: "PATCH",
          body: JSON.stringify({ parentReference: { id: client.id }, name }),
        });
        if (!moved.ok) throw new Problem(502, `OneDrive couldn't move the order's folder (${moved.status}).`);
        folder = await moved.json();
      }
      folder ??= await ensureFolder(client.id, name);
      await makeFolders(folder!.id);
      const { error } = await asUser.from("orders").update({ onedrive_path: path, onedrive_folder_id: folder!.id }).eq("id", order.id);
      if (error) throw new Problem(400, error.message);
      await rememberPath(path);
      return reply(200, { path, folder_id: folder!.id });
    }

    // For an admin, an order with no folder: one already in OneDrive named after the order (made by hand, say) becomes
    // its folder, if there's just one, in a client's folder or an event's. Failing that, the client folder named after its
    // organization is suggested, or those with a close name. Saves looking, and making the same folders twice.
    const findExisting = async (): Promise<{ folder: Item | null; suggested: string | null; close: string[] }> => {
      const [root, events] = await Promise.all([rootFolder(), eventsFolder()]);
      const name = safeName(order.margen_order_id ?? order.id);
      const organization = (order.organization as { name?: string } | null)?.name;
      // Folders follow CLIENTS / country / club / order, and ORDERS_EVENT / event / order: look in each. That sees a
      // folder made a moment ago, which OneDrive's search can take a while to.
      const at = (parentId: string, parts: string[]) => itemAt(parentId, parts).then((i) => (i?.folder ? i : null)).catch(() => null);
      const club = organization ? safeName(organization) : null;
      const [countries, eventFolders] = await Promise.all([
        club ? foldersIn(root.id).then((all) => all.filter((c) => c.name.toUpperCase() !== EVENTS)) : [],
        events ? foldersIn(events.id).catch(() => []) : [],
      ]);
      const clients = (
        await Promise.all(countries.map(async (c) => (await foldersIn(c.id).catch(() => [])).map((client) => ({ client, path: `${c.name}/${client.name}` }))))
      ).flat();
      const exact = clients.filter((x) => x.client.name.toLowerCase() === club!.toLowerCase());
      const close = exact.length ? exact : clients.filter((x) => closeName(club!, x.client.name));
      const places = [...close.slice(0, 10), ...eventFolders.map((e) => ({ client: e, path: `${EVENTS}/${e.name}` }))];
      let orders = (await Promise.all(places.map(async (x) => ({ item: await at(x.client.id, [name]), path: x.path })))).filter(
        (x): x is { item: Item; path: string } => x.item !== null,
      );
      // Failing that, OneDrive's search, for an order folder somewhere else.
      if (!orders.length) {
        const searched = (await Promise.all([foldersNamed(root, name), events ? foldersNamed(events, name) : []])).flat();
        orders = searched
          .filter((f, n) => f.path.includes("/") && searched.findIndex((g) => g.item.id === f.item.id) === n)
          .map((f) => ({ item: f.item, path: f.path.slice(0, f.path.lastIndexOf("/")) }));
      }
      if (orders.length === 1) {
        const { item, path } = orders[0];
        await makeFolders(item.id);
        const { error } = await asUser.from("orders").update({ onedrive_path: path, onedrive_folder_id: item.id }).eq("id", order.id);
        if (error) throw new Problem(400, error.message);
        await rememberPath(path);
        order.onedrive_path = path;
        order.onedrive_folder_id = item.id;
        return { folder: (await orderFolder()) ?? null, suggested: null, close: [] };
      }
      return exact.length === 1 ? { folder: null, suggested: exact[0].path, close: [] } : { folder: null, suggested: null, close: close.slice(0, 5).map((x) => x.path) };
    };

    if (body.action === "list") {
      // The folder and its files at the same time; the files only count if the folder is still there.
      const [existingFolder, existingFiles, addedBy] = await Promise.all([
        orderFolder(),
        order.onedrive_folder_id ? visibleFiles(order.onedrive_folder_id).catch(() => new Map()) : new Map(),
        // Who added each file through the app (admins only: see the order_file_events migration).
        role === "admin"
          ? asUser
              .from("order_file_events")
              .select("item_id, changed_by_name")
              .eq("order_id", order.id)
              .eq("action", "added")
              .order("changed_at")
              .then(({ data }) => new Map((data ?? []).map((e) => [e.item_id as string, e.changed_by_name as string | null])))
          : new Map<string, string | null>(),
      ]);
      let folder = existingFolder;
      let found = existingFiles;
      if (!folder) {
        if (role !== "admin") return reply(200, { set_up: false, path: order.onedrive_path, parts: [] });
        const existing = await findExisting().catch(() => ({ folder: null, suggested: null, close: [] }));
        if (!existing.folder) return reply(200, { set_up: false, path: order.onedrive_path, suggested_path: existing.suggested, close_paths: existing.close, parts: [] });
        folder = existing.folder;
        found = await visibleFiles(folder.id);
      }
      const files = [...found.values()] as (Item & { folderPath: string; part: PartKey })[];
      // Before the order has a factory, there's nothing to add for one: those parts show only if they hold files.
      const shown = partsFor(role).filter((key) => documentName || !FACTORY_PARTS.includes(key) || files.some((f) => f.part === key));
      const titleOf = (key: PartKey) =>
        key === "document" ? (documentName ?? PARTS.document.title) : PARTS[key].title;
      const parts = shown.map((key) => ({
        key,
        title: titleOf(key),
        can_add: PARTS[key].add.includes(role) && (key !== "document" || Boolean(documentName)),
        can_delete: PARTS[key].remove.includes(role),
        files: files
          .filter((f) => f.part === key)
          .map((f) => ({
            id: f.id,
            name: f.name,
            folder: f.folderPath,
            size: f.size ?? 0,
            modified_at: f.lastModifiedDateTime ?? null,
            // Admins see who changed it, and can open it in OneDrive; others see neither.
            // Files added through the app show as "SharePoint App" in OneDrive: not a person, so left out.
            modified_by: role === "admin" ? (personName(f.lastModifiedBy?.user?.displayName) ?? addedBy.get(f.id) ?? null) : null,
            web_url: role === "admin" ? (f.webUrl ?? null) : null,
          }))
          .sort((a, b) => (a.folder + "/" + a.name).localeCompare(b.folder + "/" + b.name)),
      }));
      // Where it is now: it may have been moved in OneDrive since.
      const where = pathUnderRoot(folder);
      const path = where?.includes("/") ? where.slice(0, where.lastIndexOf("/")) : order.onedrive_path;
      return reply(200, { set_up: true, path, web_url: role === "admin" ? folder.webUrl : null, parts });
    }

    const folder = await orderFolder();
    if (!folder)
      throw new Problem(409, role === "admin"
        ? "This order has no folder in OneDrive yet: create it under Files first."
        : "MARGEN hasn't set up this order's files yet. Add a note on the order to ask for them.");

    if (body.action === "upload") {
      const key = String(body.part) as PartKey;
      if (!PART_KEYS.includes(key) || !PARTS[key].add.includes(role)) throw new Problem(403, "You can't add files there.");
      const size = Number(body.size);
      if (!Number.isFinite(size) || size <= 0) throw new Problem(400, "The file is empty.");
      if (size > MAX_UPLOAD) throw new Problem(400, "The file is too large: 2 GB at most.");
      // private: into MARGEN Files' admins-only folder.
      const target = await ensurePath(folder.id, key === "margen" && body.private === true ? [...pathOf(key), PRIVATE_FOLDER] : pathOf(key));
      const name = safeName(String(body.name ?? ""));
      const session = await graphJson(`${drive()}/items/${target.id}:/${encodeURIComponent(name)}:/createUploadSession`, {
        method: "POST",
        body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }),
      });
      return reply(200, { upload_url: session.uploadUrl });
    }

    // The browser has sent a file: records who added it, once, if it's a new file in a part they may add to.
    if (body.action === "uploaded") {
      const key = String(body.part) as PartKey;
      if (!PART_KEYS.includes(key) || !PARTS[key].add.includes(role)) throw new Problem(403, "You can't add files there.");
      const itemId = String(body.item_id ?? "");
      const file = (await partFiles(folder.id, key)).find((f) => f.id === itemId);
      const recent = file?.lastModifiedDateTime && Date.now() - Date.parse(file.lastModifiedDateTime) < 60 * 60 * 1000;
      if (!file || !recent) throw new Problem(404, "That file isn't in the order's folder.");
      const { count } = await admin
        .from("order_file_events")
        .select("id", { count: "exact", head: true })
        .eq("item_id", itemId)
        .eq("action", "added");
      if (!count) {
        const { error } = await admin.from("order_file_events").insert({
          order_id: order.id,
          item_id: itemId,
          part: key,
          name: (file.folderPath ? `${file.folderPath}/` : "") + file.name,
          action: "added",
          changed_by: caller.user.id,
        });
        if (error) throw new Problem(500, "The file was added, but who added it wasn't recorded.");
      }
      return reply(200, { recorded: true });
    }

    if (body.action === "download" || body.action === "delete") {
      const itemId = String(body.item_id ?? "");
      if (!itemId || itemId.length > 200) throw new Problem(400, "Say which file.");
      const file = (await visibleFiles(folder.id)).get(itemId);
      if (!file) throw new Problem(404, "That file isn't there any more, or isn't yours to see.");
      if (body.action === "download") {
        const item = await graphJson(`${drive()}/items/${encodeURIComponent(itemId)}`);
        const link = item["@microsoft.graph.downloadUrl"];
        if (!link) throw new Problem(502, "OneDrive didn't give a download link. Try again in a moment.");
        return reply(200, { url: link, name: file.name });
      }
      if (!PARTS[file.part].remove.includes(role)) throw new Problem(403, "You can't delete files there.");
      const { count: approved, error: unknown } = await admin
        .from("order_approvals")
        .select("item_id", { count: "exact", head: true })
        .eq("order_id", order.id)
        .eq("item_id", itemId);
      if (unknown) throw new Problem(500, "Couldn't check whether the file is approved. Try again in a moment.");
      if (approved) throw new Problem(409, "That file is approved. Move the order back a step first, then delete it.");
      await graphJson(`${drive()}/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
      await admin.from("order_file_events").insert({
        order_id: order.id,
        item_id: itemId,
        part: file.part,
        name: (file.folderPath ? `${file.folderPath}/` : "") + file.name,
        action: "deleted",
        changed_by: caller.user.id,
      });
      return reply(200, { deleted: true });
    }

    throw new Problem(400, "Unknown action.");
  } catch (e) {
    if (e instanceof Problem) return reply(e.status, { error: e.message });
    console.error(e);
    return reply(500, { error: "Something went wrong with OneDrive. Try again in a moment." });
  }
});
