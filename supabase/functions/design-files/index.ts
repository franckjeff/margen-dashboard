// Design files in the business OneDrive, for tasks with the Design label (see "Design files" in the README).
//
// Admins approve folders for each Designer (design_locations). A design task works in a folder inside one of them
// (task_designs), which holds a folder for each version: V1, V2… Order files are another function's (onedrive); this
// one only shares its Microsoft connection.
//
// What someone may do with a task's design comes from the database's design_access(), asked as them. Whether a folder or
// file is inside the approved folder is worked out here for every request, from OneDrive's own ids: never from a path
// or a parent the browser sent.
//
// JSON { action, ... }, from a signed-in user:
//   browse      { folder_id? }                       admins: the folders in MARGEN's OneDrive folder, to approve one.
//   approve     { designer_id, folder_id, confirmed } admins: approves a folder for a Designer.
//   pick        { location_id, folder_id? }          the folders inside an approved one, to choose a task's.
//   choose      { task_id, location_id, folder_id?, new_folder? }  sets the task's folder, making new_folder in it
//               ("OUTRIGGER/2027_1" for a folder in a folder, using the first when it's there already).
//   overview    { task_id }                          where the task's folder is, its versions, and the one in review.
//   folder      { task_id, folder_id }               what's in a folder.
//   new_folder  { task_id, folder_id, name }
//   new_version { task_id }                          the next V folder in the task's folder.
//   upload      { task_id, folder_id, name, size, replace? }   replace: instead of a file with that name, whose earlier
//               contents OneDrive keeps. Gives a one-off link; the browser sends the file straight to Microsoft.
//   uploaded    { task_id, item_id }                 records who added it.
//   download    { task_id, item_id }                 a short-lived link.
//   delete      { task_id, item_id }                 a file inside the task's folder, to OneDrive's recycle bin.
//   delete_folder { task_id, folder_id }             a folder inside the task's, with all it holds, to the recycle bin.
//   to_order    { task_id, order_id, file_ids }      admins: copies files of the approved version to the order's Artwork.
//   send        { task_id, message?, reviewer_id? }  the Designer: sends the latest version for review.
//
// It needs the onedrive function's secrets. MARGEN's folder is the first part of ONEDRIVE_ROOT ("MARGEN" on PROD, the
// test folder on TEST), or ONEDRIVE_DESIGN_ROOT when that's set.
import { createClient } from "npm:@supabase/supabase-js@2";
import { eventsRoot } from "../_shared/orderFolders.ts";
import { allUnder, childrenOf, cleanId, copyFile, drive, ensureFolder, env, filesUnder, graph, type Item, itemAtTop, itemById, makeFolder, Problem, said, trailTo } from "./graph.ts";
import { folderKept, foldersInPath, nameProblem, nextVersion, pathProblem, sameFiles, versionClosed, versionNumber } from "./names.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_UPLOAD = 2 * 1024 * 1024 * 1024; // 2 GB
const PRICE_FOLDERS = ["margen files", "factory files"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const safeName = (name: string) =>
  // eslint-disable-next-line no-control-regex -- the control characters are what it takes out
  name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim().replace(/[. ]+$/, "").slice(0, 200) || "file";
const uuid = (value: unknown, what: string) => {
  const id = String(value ?? "");
  if (!UUID.test(id)) throw new Problem(400, `Say which ${what}.`);
  return id;
};

type Access = {
  designer_id: string | null;
  state: string | null;
  location_id: string | null;
  location_folder_id: string | null;
  folder_id: string | null;
  root_id: string | null;
  path: string | null;
  can_add: boolean;
  can_choose: boolean;
  can_delete: boolean;
  can_send: boolean;
};
type SentFile = { id: string; name: string; size: number; tag: string };
type Review = { id: string; task_id: string; version_folder_id: string; version_name: string; status: string; files: SentFile[] };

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

const topParts = () => (env("ONEDRIVE_DESIGN_ROOT") || env("ONEDRIVE_ROOT").split("/").filter(Boolean)[0]).split("/").filter(Boolean);
// Folders that hardly ever move, remembered for a few minutes: each look at OneDrive takes a moment.
const remembered = new Map<string, { item: Item; until: number }>();
async function fixedFolder(parts: string[]): Promise<Item | null> {
  const key = parts.join("/");
  const known = remembered.get(key);
  if (known && known.until > Date.now()) return known.item;
  const item = await itemAtTop(parts);
  if (item) remembered.set(key, { item, until: Date.now() + 5 * 60_000 });
  return item;
}
// The folders that hold the orders' own: the clients', and the events' if there is one.
const orderFolders = () => [fixedFolder(env("ONEDRIVE_ROOT").split("/").filter(Boolean)), fixedFolder(eventsRoot(env("ONEDRIVE_ROOT")))];
async function topFolder(): Promise<Item> {
  const top = await fixedFolder(topParts());
  if (!top?.folder) throw new Problem(503, "MARGEN's OneDrive folder isn't there any more.");
  return top;
}
// Where a folder is under MARGEN's own: "DESIGN/Workspace".
const pathOf = (trail: Item[]) => trail.slice(1).map((i) => i.name).join("/");
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
const foldersIn = (items: Item[]) => items.filter((i) => i.folder).sort(byName);
const brief = (i: Item) => ({ id: i.id, name: i.name });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });
  if (!["ONEDRIVE_TENANT_ID", "ONEDRIVE_CLIENT_ID", "ONEDRIVE_CLIENT_SECRET", "ONEDRIVE_DRIVE_ID", "ONEDRIVE_ROOT"].every(env))
    return reply(503, { error: "OneDrive isn't set up yet." });

  const url = env("SUPABASE_URL");
  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), options);
  const jwt = req.headers.get("Authorization")?.replace(/^Bearer /i, "") ?? "";
  const { data: caller } = await admin.auth.getUser(jwt);
  if (!caller.user) return reply(401, { error: "Sign in again, then try once more." });
  const me = caller.user.id;
  const asUser = createClient(url, env("SUPABASE_ANON_KEY"), { ...options, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const sid = sessionOf(jwt);
  const [{ data: profile }, { data: view }] = await Promise.all([
    admin.from("profiles").select("role, automation, disabled_at, first_name, last_name, email").eq("id", me).maybeSingle(),
    sid ? admin.from("view_as_sessions").select("expires_at, stopped_at").eq("session_id", sid).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!profile || profile.disabled_at || !["admin", "marketing", "designer"].includes(profile.role))
    return reply(403, { error: "Design files aren't open to your account." });
  const myName = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim() || profile.email;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "The request wasn't readable." });
  }

  // An admin's View as (see the view-as function) only looks, and only while it lasts.
  if (view && (view.stopped_at || new Date(view.expires_at) <= new Date())) return reply(403, { error: "This View as has ended. Close this tab." });
  if (view && !["overview", "folder", "pick"].includes(String(body.action)))
    return reply(403, { error: "You're viewing as someone else, which is read only: files can't be opened or changed." });

  const log = (task: string, what: string) =>
    admin.from("record_events").insert({ task_id: task, action: "updated", changes: { design: { to: what } }, changed_by: me });
  const rememberAdded = (task: string, item: string) =>
    admin.from("design_files").upsert({ item_id: item, task_id: task, added_by: me, added_by_name: myName }, { onConflict: "item_id", ignoreDuplicates: true });

  try {
    // Approving folders: admins, in person.
    if (body.action === "browse" || body.action === "approve") {
      if (profile.role !== "admin" || profile.automation) throw new Problem(403, "Only admins can approve a Designer's folders.");
      const top = await topFolder();
      const item = body.folder_id ? await itemById(cleanId(body.folder_id)) : top;
      const trail = item?.folder ? await trailTo(item, top.id) : null;
      if (!item || !trail) throw new Problem(404, "That folder isn't in MARGEN's OneDrive folder.");
      const [items, ...holders] = await Promise.all([childrenOf(item.id), ...orderFolders()]);
      const [clients, events] = holders;
      const clientsTrail = clients ? await trailTo(clients, top.id) : null;
      const inOrders = holders.some((h) => h && h.id !== top.id && trail.some((i) => i.id === h.id));
      const refused =
        trail.length === 1
          ? "This is MARGEN's whole folder: open one inside it."
          : clientsTrail?.some((i) => i.id === item.id)
            ? "This folder holds every client's files: open one inside it."
            : events?.id === item.id
              ? "This folder holds every event's files: open one inside it."
            : null;
      const prices = inOrders || [...trail, ...items.filter((i) => i.folder)].some((i) => PRICE_FOLDERS.includes(i.name.trim().toLowerCase()));
      const path = pathOf(trail);
      if (body.action === "browse") return reply(200, { id: item.id, path, trail: trail.map(brief), folders: foldersIn(items).map(brief), refused, prices });

      if (refused) throw new Problem(400, refused);
      if (prices && body.confirmed !== true) throw new Problem(409, "This folder may hold prices. Confirm that the Designer may see them.");
      const designer = uuid(body.designer_id, "Designer");
      const { data: person } = await admin.from("profiles").select("role, disabled_at").eq("id", designer).maybeSingle();
      if (person?.role !== "designer" || person.disabled_at) throw new Problem(400, "That isn't an active Designer's account.");
      const { data: made, error } = await admin
        .from("design_locations")
        .insert({ designer_id: designer, folder_id: item.id, path, approved_by: me, approved_by_name: myName })
        .select("id")
        .single();
      if (error?.code === "23505") throw new Problem(409, "This folder is already approved for them.");
      if (error) throw error;
      return reply(200, { id: made.id, path });
    }

    // An approved folder the user may choose from: the database's rules decide which they see.
    const locationOf = async (value: unknown) => {
      const { data } = await asUser.from("design_locations").select("id, designer_id, folder_id, path").eq("id", uuid(value, "folder")).is("removed_at", null).maybeSingle();
      if (!data) throw new Problem(404, "That folder isn't approved any more, or isn't yours to use.");
      return data;
    };
    if (body.action === "pick") {
      const place = await locationOf(body.location_id);
      const item = await itemById(body.folder_id ? cleanId(body.folder_id) : place.folder_id);
      const trail = item?.folder ? await trailTo(item, place.folder_id) : null;
      if (!item || !trail) throw new Problem(404, "That folder isn't inside the approved one.");
      return reply(200, { id: item.id, trail: trail.map(brief), folders: foldersIn(await childrenOf(item.id)).map(brief) });
    }

    // Everything else is about one design task the user can see.
    const task = uuid(body.task_id, "task");
    const { data: allowed, error: unknown } = await asUser.rpc("design_access", { p_task: task });
    if (unknown) throw unknown;
    const access = allowed as Access | null;
    if (!access) throw new Problem(404, "That design isn't there, or isn't yours to see.");

    if (body.action === "choose") {
      if (!access.can_choose) throw new Problem(403, "You can't choose this task's folder. If it's in review, decide on that first.");
      const place = await locationOf(body.location_id);
      if (place.designer_id !== access.designer_id) throw new Problem(400, "That folder is approved for another Designer.");
      const top = await topFolder();
      let item = await itemById(body.folder_id ? cleanId(body.folder_id) : place.folder_id);
      let trail = item?.folder ? await trailTo(item, top.id) : null;
      if (!item || !trail?.some((i) => i.id === place.folder_id)) throw new Problem(404, "That folder isn't inside the approved one.");
      if (body.new_folder) {
        const problem = pathProblem(String(body.new_folder));
        if (problem) throw new Problem(400, problem);
        if (versionNumber(item.name) !== null) throw new Problem(400, `Choose the folder that holds the versions, not ${item.name} itself.`);
        const names = foldersInPath(String(body.new_folder));
        for (const [n, name] of names.entries()) {
          // The folders on the way are used when they're there; the last one is this task's own, so it has to be new.
          const last = n === names.length - 1;
          const there: Item | undefined = last ? undefined : foldersIn(await childrenOf(item.id)).find((i) => i.name.toLowerCase() === name.toLowerCase());
          const made: Item | null = there ?? (await makeFolder(item.id, name));
          if (!made) throw new Problem(409, `"${name}" is already in ${item.name}. Open it and choose it, or use another name.`);
          if (!there) await rememberAdded(task, made.id);
          item = made;
          trail = [...trail, made];
        }
      }
      if (versionNumber(item.name) !== null) throw new Problem(400, `Choose the folder that holds the versions, not ${item.name} itself.`);
      const path = pathOf(trail);
      const { error } = await admin.from("task_designs").update({ location_id: place.id, folder_id: item.id, path, updated_at: new Date().toISOString() }).eq("task_id", task);
      if (error) throw error;
      if (path !== access.path) await log(task, `Folder set to ${path.split("/").join(" / ")}`);
      return reply(200, { path });
    }

    if (!access.root_id || !access.folder_id) {
      if (body.action === "overview") return reply(200, { access, needs_folder: true });
      throw new Problem(409, "This task needs a folder first.");
    }
    const rootId = access.root_id;
    // The folder or file with this id, with the folders down to it, when it's inside what this user may see.
    const inside = async (value: unknown, what: "folder" | "file") => {
      const item = await itemById(cleanId(value, what));
      const trail = item && (what === "folder" ? item.folder : item.file) ? await trailTo(item, rootId) : null;
      if (!item || !trail) throw new Problem(404, `That ${what} isn't there any more, or isn't yours to see.`);
      return { item, trail };
    };
    const reviewsOf = async (folders: string[]): Promise<Review[]> => {
      const { data, error } = await admin.from("design_reviews").select("id, task_id, version_folder_id, version_name, status, files").in("version_folder_id", folders).neq("status", "withdrawn").order("sent_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Review[];
    };
    // The review that closes a folder to changes, if there is one: of the version it is, or is inside.
    const closedBy = async (trail: Item[]) => {
      const reviews = await reviewsOf(trail.map((i) => i.id));
      if (!reviews.length) return null;
      const version = reviews[0].version_folder_id;
      const needsChanges = reviews.every((r) => r.status === "changes_requested" && r.version_folder_id === version);
      const latest = needsChanges && versionsIn(await childrenOf(cleanId(access.folder_id)))[0]?.id === version;
      return versionClosed(reviews.map((r) => r.status), latest) ? reviews[0] : null;
    };
    const mayAdd = async (trail: Item[]) => {
      if (!access.can_add) throw new Problem(403, "You can't add to this design's folders.");
      const closed = await closedBy(trail);
      if (closed) throw new Problem(409, `${closed.version_name} is closed. Make a new version for your changes.`);
    };
    // What's inside the task's own folder can be deleted by the people who see its design; by its Designer until it's
    // finished. Admins can also delete files elsewhere in the approved folder.
    const mayDelete = !view && (profile.role !== "designer" || access.can_add);
    const belowTaskFolder = (trail: Item[]) => {
      const from = trail.findIndex((i) => i.id === access.folder_id);
      return from >= 0 && trail.length > from + 1;
    };
    // "V2", or "V2 / Fonts", as the history names a folder.
    const placeName = (trail: Item[]) => {
      const from = trail.findIndex((i) => i.id === access.folder_id);
      return (from >= 0 && trail.length > from + 1 ? trail.slice(from + 1) : trail.slice(-1)).map((i) => i.name).join(" / ");
    };
    const taskFolder = async () => {
      const item = await itemById(cleanId(access.folder_id));
      const trail = item?.folder ? await trailTo(item, rootId) : null;
      return item && trail ? { item, trail } : null;
    };
    const versionsIn = (items: Item[]) =>
      items
        .filter((i) => i.folder && versionNumber(i.name) !== null)
        .sort((a, b) => versionNumber(b.name)! - versionNumber(a.name)! || (b.lastModifiedDateTime ?? "").localeCompare(a.lastModifiedDateTime ?? ""));
    const sentFile = (f: Item): SentFile => ({ id: f.id, name: f.name, size: f.size ?? 0, tag: f.cTag ?? "" });
    const picture = (i: Item, size: "medium" | "large" = "medium") => i.thumbnails?.[0]?.[size]?.url ?? null;

    if (body.action === "overview") {
      const found = await taskFolder();
      if (!found) return reply(200, { access, needs_folder: true, problem: "The task's folder was deleted, or moved out of the approved one." });
      const versions = versionsIn(await childrenOf(found.item.id));
      const reviews = await reviewsOf([...versions.map((v) => v.id), "none"]);
      // The version in review, or the approved one: its files as they are now, and what changed since they were sent.
      const { data: last } = await admin.from("design_reviews").select("id, task_id, version_folder_id, version_name, status, files").eq("task_id", task).in("status", ["in_review", "approved"]).order("sent_at", { ascending: false }).limit(1).maybeSingle();
      let review = null;
      if (last) {
        const sent = (last as Review).files;
        const now = await filesUnder(last.version_folder_id, true).catch((e) => {
          if (e instanceof Problem && e.status === 404) return [] as Item[];
          throw e;
        });
        review = {
          id: last.id,
          files: now.map((f) => ({ id: f.id, name: f.name, size: f.size ?? 0, preview: picture(f), large: picture(f, "large"), sent: sent.some((s) => s.id === f.id && s.tag === f.cTag) })),
          changed: [
            ...sent.filter((s) => !now.some((f) => f.id === s.id)).map((s) => `${s.name} was deleted`),
            ...now.filter((f) => !sent.some((s) => s.id === f.id)).map((f) => `${f.name} was added`),
            ...now.filter((f) => sent.some((s) => s.id === f.id && s.tag !== f.cTag)).map((f) => `${f.name} was changed`),
          ],
        };
      }
      const sentBefore = versions[0] ? reviews.filter((r) => r.version_folder_id === versions[0].id) : [];
      const latestFiles = access.can_send && versions[0] && !versionClosed(sentBefore.map((r) => r.status), true) ? (await filesUnder(versions[0].id)).map(sentFile) : [];
      return reply(200, {
        access,
        needs_folder: false,
        web_url: found.item.webUrl ?? null,
        trail: found.trail.map(brief),
        versions: versions.map((v) => ({ id: v.id, name: v.name, items: v.folder?.childCount ?? 0, status: reviews.find((r) => r.version_folder_id === v.id)?.status ?? null })),
        review,
        // What Send for review would send, for the task's Designer.
        latest_files: latestFiles.map((f) => f.name),
        // Whether it's still what changes were asked for: there's nothing new to review then.
        latest_unchanged: Boolean(latestFiles.length && sentBefore[0] && sameFiles(sentBefore[0].files, latestFiles)),
      });
    }

    if (body.action === "folder") {
      const { item, trail } = await inside(body.folder_id, "folder");
      const items = await childrenOf(item.id, true);
      const ids = items.map((i) => i.id);
      const added = new Map<string, string | null>();
      for (let n = 0; n < ids.length; n += 100) {
        const { data } = await admin.from("design_files").select("item_id, added_by_name").in("item_id", ids.slice(n, n + 100));
        for (const row of data ?? []) added.set(row.item_id, row.added_by_name);
      }
      const closed = await reviewsOf(trail.map((i) => i.id));
      const kept = new Set((await reviewsOf([...trail.map((i) => i.id), "none"])).filter((r) => r.status !== "changes_requested").flatMap((r) => r.files.map((f) => f.id)));
      const inFolders = foldersIn(items);
      const keeps = (r: Review) => r.status !== "changes_requested";
      const canDelete = mayDelete && trail.some((i) => i.id === access.folder_id) && !closed.some(keeps);
      const reviewed = canDelete && inFolders.length ? new Set((await reviewsOf(inFolders.map((i) => i.id))).filter(keeps).map((r) => r.version_folder_id)) : new Set();
      return reply(200, {
        id: item.id,
        name: item.name,
        web_url: item.webUrl ?? null,
        can_add: access.can_add && !(closed.length && (await closedBy(trail))),
        folders: inFolders.map((i) => ({ ...brief(i), items: i.folder?.childCount ?? 0, can_delete: canDelete && !reviewed.has(i.id) })),
        files: items
          .filter((i) => i.file)
          .sort(byName)
          .map((i) => ({
            id: i.id,
            name: i.name,
            size: i.size ?? 0,
            modified_at: i.lastModifiedDateTime ?? null,
            added_by: added.get(i.id) ?? null,
            preview: picture(i),
            can_delete: (access.can_delete || canDelete) && !kept.has(i.id),
          })),
      });
    }

    if (body.action === "new_folder") {
      const { item, trail } = await inside(body.folder_id, "folder");
      await mayAdd(trail);
      const name = String(body.name ?? "").trim();
      const problem = nameProblem(name);
      if (problem) throw new Problem(400, problem);
      const made = await makeFolder(item.id, name);
      if (!made) throw new Problem(409, `"${name}" is already in ${item.name}.`);
      await Promise.all([rememberAdded(task, made.id), log(task, `Folder ${placeName([...trail, made])} added`)]);
      return reply(200, brief(made));
    }

    if (body.action === "new_version") {
      if (!access.can_add) throw new Problem(403, "You can't add to this design's folders.");
      if (access.state === "in_review") throw new Problem(409, "This design is in review. Withdraw it, or wait for the decision, before starting a new version.");
      const found = await taskFolder();
      if (!found) throw new Problem(409, "The task's folder isn't there any more. Choose another first.");
      // A deleted version's number is used again, unless it was approved.
      const { data: past } = await admin.from("design_reviews").select("version_name").eq("task_id", task).eq("status", "approved");
      let taken: string[] = (past ?? []).map((r) => r.version_name);
      for (let tries = 0; tries < 6; tries++) {
        // Read again each time: someone else may have just made one.
        const names = (await childrenOf(found.item.id)).filter((i) => i.folder).map((i) => i.name);
        const name = nextVersion([...names, ...taken]);
        const made = await makeFolder(found.item.id, name);
        if (made) {
          await Promise.all([rememberAdded(task, made.id), log(task, `${name} started`)]);
          return reply(200, brief(made));
        }
        taken = [...taken, name];
      }
      throw new Problem(409, "Couldn't make the next version. Try again in a moment.");
    }

    if (body.action === "upload") {
      const { item, trail } = await inside(body.folder_id, "folder");
      await mayAdd(trail);
      const size = Number(body.size);
      if (!Number.isFinite(size) || size <= 0) throw new Problem(400, "The file is empty.");
      if (size > MAX_UPLOAD) throw new Problem(400, "The file is too large: 2 GB at most.");
      const name = safeName(String(body.name ?? ""));
      const there = body.replace === true ? (await childrenOf(item.id)).find((i) => i.file && i.name.toLowerCase() === name.toLowerCase()) : undefined;
      if (there) {
        // One moved here from a version that was approved, or is in review.
        const { data: used, error } = await admin.from("design_reviews").select("id").in("status", ["in_review", "approved"]).contains("files", JSON.stringify([{ id: there.id }])).limit(1);
        if (error) throw error;
        if (used.length) throw new Problem(409, `${there.name} is part of a design that's approved or in review, so it can't be replaced.`);
      }
      const res = await graph(`${drive()}/items/${item.id}:/${encodeURIComponent(there?.name ?? name)}:/createUploadSession`, {
        method: "POST",
        body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": there ? "replace" : "rename" } }),
      });
      if (!res.ok) throw said(res.status);
      return reply(200, { upload_url: (await res.json()).uploadUrl, replaces: Boolean(there) });
    }

    if (body.action === "uploaded") {
      if (!access.can_add) throw new Problem(403, "You can't add to this design's folders.");
      const { item, trail } = await inside(body.item_id, "file");
      if (Date.now() - Date.parse(item.lastModifiedDateTime ?? "") > 60 * 60 * 1000) throw new Problem(409, "That file was added a while ago.");
      if (body.replaced === true) {
        await mayAdd(trail.slice(0, -1));
        await Promise.all([
          admin.from("design_files").upsert({ item_id: item.id, task_id: task, added_by: me, added_by_name: myName, added_at: new Date().toISOString() }, { onConflict: "item_id" }),
          log(task, `${item.name} replaced in ${placeName(trail.slice(0, -1))}`),
        ]);
        return reply(200, { name: item.name });
      }
      const { data: known } = await admin.from("design_files").select("item_id").eq("item_id", item.id).maybeSingle();
      if (!known) await Promise.all([rememberAdded(task, item.id), log(task, `${item.name} added to ${placeName(trail.slice(0, -1))}`)]);
      return reply(200, { name: item.name });
    }

    if (body.action === "download" || body.action === "delete") {
      const { item, trail } = await inside(body.item_id, "file");
      if (body.action === "download") {
        const res = await graph(`${drive()}/items/${item.id}`);
        const link = res.ok ? ((await res.json()) as Item)["@microsoft.graph.downloadUrl"] : null;
        if (!link) throw new Problem(502, "OneDrive didn't give a link. Try again in a moment.");
        return reply(200, { url: link, name: item.name });
      }
      if (!access.can_delete) {
        if (!mayDelete) throw new Problem(403, "This design is finished, so its files can't be deleted.");
        if (!belowTaskFolder(trail)) throw new Problem(403, "Only files inside this task's own folder can be deleted.");
        // Nor one added to a version since it was sent: only an admin tidies those.
        const closed = (await reviewsOf(trail.map((i) => i.id))).find((r) => r.status !== "changes_requested");
        if (closed) throw new Problem(409, `${closed.version_name} is ${closed.status === "approved" ? "approved" : "in review"}, so its files can't be deleted.`);
      }
      const { data: used, error } = await admin.from("design_reviews").select("status").in("status", ["in_review", "approved"]).contains("files", JSON.stringify([{ id: item.id }])).limit(1);
      if (error) throw error;
      if (used.length) throw new Problem(409, used[0].status === "approved" ? "That file is part of an approved design, so it can't be deleted here." : "That file is in review: decide on it first.");
      const gone = await graph(`${drive()}/items/${item.id}`, { method: "DELETE" });
      if (!gone.ok && gone.status !== 404) throw said(gone.status);
      await log(task, `${item.name} deleted from ${placeName(trail.slice(0, -1))}`);
      return reply(200, { deleted: true });
    }

    if (body.action === "delete_folder") {
      if (!mayDelete) throw new Problem(403, "This design is finished, so its folders can't be deleted.");
      const { item, trail } = await inside(body.folder_id, "folder");
      if (!belowTaskFolder(trail)) throw new Problem(403, "Only folders inside this task's own folder can be deleted.");
      const under = await allUnder(item.id);
      const folders = [item.id, ...under.filter((i) => i.folder).map((i) => i.id)];
      const files = new Set(under.filter((i) => i.file).map((i) => i.id));
      const inBatches = async <T>(ids: string[], read: (some: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>) => {
        const rows: T[] = [];
        for (let n = 0; n < ids.length; n += 50) {
          const { data, error } = await read(ids.slice(n, n + 50));
          if (error) throw error;
          rows.push(...(data ?? []));
        }
        return rows;
      };
      const [versions, mine, tasks, places] = await Promise.all([
        inBatches([...trail.map((i) => i.id), ...folders.slice(1)], (ids) => admin.from("design_reviews").select("status").in("version_folder_id", ids).in("status", ["in_review", "approved"])),
        // And this task's reviewed files that were moved since.
        inBatches([task], (ids) => admin.from("design_reviews").select("status, files").in("task_id", ids).in("status", ["in_review", "approved"])),
        inBatches(folders, (ids) => admin.from("task_designs").select("task_id").in("folder_id", ids)),
        inBatches(folders, (ids) => admin.from("design_locations").select("id").in("folder_id", ids).is("removed_at", null)),
      ]);
      const moved = mine.filter((r) => (r.files as SentFile[]).some((f) => files.has(f.id)));
      const kept = folderKept(item.name, { statuses: [...versions, ...moved].map((r) => r.status), anotherTasks: tasks.length > 0, approvedFolder: places.length > 0 });
      if (kept) throw new Problem(409, kept);
      const gone = await graph(`${drive()}/items/${item.id}`, { method: "DELETE" });
      if (!gone.ok && gone.status !== 404) throw said(gone.status);
      await log(task, `Folder ${placeName(trail)} deleted${files.size ? `, with ${files.size} ${files.size === 1 ? "file" : "files"}` : ""}`);
      return reply(200, { deleted: true });
    }

    if (body.action === "to_order") {
      if (profile.role !== "admin" || profile.automation) throw new Problem(403, "Only admins can send a design to an order.");
      const { data: approved } = await admin.from("design_reviews").select("id, version_folder_id, version_name, files").eq("task_id", task).eq("status", "approved").order("sent_at", { ascending: false }).limit(1).maybeSingle();
      if (access.state !== "approved" || !approved) throw new Problem(409, "This design isn't approved any more. Look at the task again.");
      const { data: order } = await asUser.from("orders").select("id, margen_order_id, onedrive_folder_id, order_status, archived_at").eq("id", uuid(body.order_id, "order")).maybeSingle();
      if (!order || order.archived_at || ["shipped", "cancelled"].includes(order.order_status)) throw new Problem(409, "That order isn't open any more.");
      const wanted = [...new Set(Array.isArray(body.file_ids) ? body.file_ids.map(String) : [])];
      const chosen = (approved.files as SentFile[]).filter((f) => wanted.includes(f.id));
      if (!chosen.length || chosen.length !== wanted.length) throw new Problem(400, "Choose files of the approved version.");

      // The order's folder has to be in the clients' or the events', wherever the order says it is.
      const holders = (await Promise.all(orderFolders())).filter((h) => h !== null);
      const home = order.onedrive_folder_id ? await itemById(cleanId(order.onedrive_folder_id)) : null;
      if (!home?.folder || !(await Promise.all(holders.map((h) => trailTo(home, h.id)))).some(Boolean))
        throw new Problem(409, `${order.margen_order_id} has no OneDrive folder yet. Create it on the order's page, then send the design again.`);
      // What was approved is what goes: a file changed since then doesn't.
      const now = await filesUnder(approved.version_folder_id);
      const files = chosen.map((f) => ({ ...f, now: now.find((i) => i.id === f.id) }));
      const other = files.find((f) => !f.now || f.now.cTag !== f.tag);
      if (other) throw new Problem(409, `${other.name} was ${other.now ? "changed" : "deleted"} since the approval, so it can't be sent.`);

      const artwork = await ensureFolder((await ensureFolder(home.id, "MARGEN Files")).id, "Artwork");
      // The folders inside the version are kept: "Fonts/logo.otf" goes in Artwork/Fonts.
      const folders = new Map<string, string>([["", artwork.id]]);
      for (const f of files) {
        const parts = f.name.split("/").slice(0, -1);
        for (let n = 1; n <= parts.length; n++) {
          const path = parts.slice(0, n).join("/");
          if (!folders.has(path)) folders.set(path, (await ensureFolder(folders.get(parts.slice(0, n - 1).join("/"))!, parts[n - 1])).id);
        }
      }
      const until = Date.now() + 90_000;
      const copied: { id: string; from: string; name: string }[] = [];
      const failed: { id: string; name: string; why: string }[] = [];
      const queue = [...files];
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          for (let f = queue.shift(); f; f = queue.shift()) {
            const inside = f.name.split("/").slice(0, -1).join("/");
            try {
              const copy = await copyFile(f.id, folders.get(inside)!, until);
              copied.push({ id: copy.id, from: f.id, name: (inside ? `${inside}/` : "") + copy.name });
            } catch (e) {
              if (!(e instanceof Problem)) console.error(e);
              failed.push({ id: f.id, name: f.name, why: e instanceof Problem ? e.message : "Something went wrong with OneDrive." });
            }
          }
        }),
      );
      if (copied.length) {
        copied.sort(byName);
        const { error: unlogged } = await admin.from("order_file_events").insert(copied.map((f) => ({ order_id: order.id, item_id: f.id, part: "artwork", name: f.name, action: "added", changed_by: me })));
        const { error } = await asUser.rpc("record_design_send", { p_review: approved.id, p_order: order.id, p_files: copied.map(({ id, name }) => ({ id, name })) });
        if (unlogged || error) {
          console.error(unlogged ?? error);
          throw new Problem(500, `The files are on ${order.margen_order_id}, but that wasn't recorded here. Don't send them again.`);
        }
      }
      return reply(200, { order: order.margen_order_id, copied: copied.map(({ from, name }) => ({ id: from, name })), failed });
    }

    if (body.action === "send") {
      if (!access.can_send) throw new Problem(403, "This design can't be sent for review now. Look at the task again.");
      const found = await taskFolder();
      if (!found) throw new Problem(409, "The task's folder isn't there any more. Ask an admin to choose another.");
      const [latest] = versionsIn(await childrenOf(found.item.id));
      if (!latest) throw new Problem(409, "Start a version and add your design to it first.");
      const files = (await filesUnder(latest.id)).map(sentFile);
      if (!files.length) throw new Problem(409, `Add your design to ${latest.name} first.`);
      const [before] = await reviewsOf([latest.id]);
      if (before?.status === "changes_requested" && sameFiles(before.files, files)) throw new Problem(409, `${latest.name} hasn't changed since changes were asked for. Update its files first.`);
      const { error } = await admin.rpc("send_design_review", {
        p_user: me,
        p_task: task,
        p_folder: latest.id,
        p_version: latest.name,
        p_files: files,
        p_message: String(body.message ?? "").slice(0, 2000),
        p_reviewer: body.reviewer_id ? uuid(body.reviewer_id, "reviewer") : null,
      });
      // The database's own sentences ("Choose an admin to review it."), and nothing else of its errors.
      if (error && (error.code === "P0001" || error.code === "42501")) throw new Problem(409, error.message);
      if (error) throw error;
      return reply(200, { sent: latest.name });
    }

    throw new Problem(400, "Unknown action.");
  } catch (e) {
    if (e instanceof Problem) return reply(e.status, { error: e.message });
    console.error(e);
    return reply(500, { error: "Something went wrong with OneDrive. Try again in a moment." });
  }
});
