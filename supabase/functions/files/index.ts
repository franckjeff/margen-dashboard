// Pictures in formatted text, bug report screenshots and files, and item front images, kept in Cloudflare R2
// (private: nothing in the bucket is public).
//
//   upload  a form with `file` and `call_id`, `task_id`, `bug_report_id` or `item_id`: adds the picture's row as the
//           signed-in user, so the database decides whether they may (see the files migration), then puts the file in
//           R2 at the path the database gave it, in a folder for what it belongs to (see the item_images migration):
//           items/<item>/front-<file>.jpg, tasks/<task>/<file>.png, calls/…, bug-reports/…. An item keeps one front
//           image: adding one removes the one before. A bug report also takes documents (DOCUMENTS below), whose
//           type is set from the file name's extension (bug_report_files migration).
//           An athlete's profile photo is different: a form with `athlete_id`, `file` (exactly 1080 x 1080) and `small`
//           (its 160 x 160 copy), both JPEG. Their real size is read here, then the two replace the photo before in
//           one go (see the athlete_photos migration), in athletes/<athlete>/.
//           A task takes the same documents as a bug report (task_files migration).
//           A social post's pictures (`social_post_id`) are JPEG, PNG or WebP, at most 20 (see the social_calendar
//           migration), in social/<post>/.
//   copy    JSON { action: "copy", from_post, to_post }: copies a social post's pictures onto another post, in order,
//           for a new option or a duplicate. Or { action: "copy", to_task, ids }: copies files of other tasks onto a new
//           one (Clone), each on its own; gives back each one's new id, and the names of those that couldn't be.
//   links   JSON { action: "links", ids: [...] }: a link for each file the user may see, valid for an hour. With download: true, a picture's link saves it too. Files
//           they may not see are left out; athletes also get the small photo of athletes going to an event. A document's link downloads it under its own name, never opens it.
//   item_pictures  JSON { action: "item_pictures", ids: [...] }: the front images themselves (base64), at most 10, of the
//           items the user may see, for the order template made in the browser.
// Each call also tidies a little: it deletes from R2 a few files whose rows were removed (private.removed_files), and
// moves a few files stored before folders existed (at the top of the bucket, under their id) into their folder.
//
// It needs these secrets on the project (scripts/set-r2-secrets.mjs sets them): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY and R2_BUCKET. The R2 keys never reach the browser.
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1";
import { Buffer } from "node:buffer";
import { jpegSize } from "./jpeg.ts";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
// Documents a bug report or task can carry, by extension. Their type comes from the name, as browsers don't always give one.
const DOCUMENTS: Record<string, string> = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
};
const documentType = (name: string) => DOCUMENTS[name.toLowerCase().split(".").pop() ?? ""] ?? null;
const MAX_BYTES = 10 * 1024 * 1024;
const PHOTO = { full: { side: 1080, bytes: 5 * 1024 * 1024 }, small: { side: 160, bytes: 512 * 1024 } };
const LINK_SECONDS = 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function storage() {
  const account = Deno.env.get("R2_ACCOUNT_ID");
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
  const bucket = Deno.env.get("R2_BUCKET");
  if (!account || !accessKeyId || !secretAccessKey || !bucket) return null;
  return {
    client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" }),
    bucket,
    url: (key: string) => `https://${account}.r2.cloudflarestorage.com/${bucket}/${key}`,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const r2 = storage();
  if (!r2) return reply(503, { error: "Picture storage isn't set up yet." });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { autoRefreshToken: false, persistSession: false } });
  const token = req.headers.get("Authorization")?.replace(/^Bearer /i, "") ?? "";
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller.user) return reply(401, { error: "Sign in again, then try once more." });
  // As the user, so the access rules apply.
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  // Deletes from R2 a few of the files whose rows are gone, then moves a few old files into their folder (a copy, then
  // the old one deleted). One that fails stays on its list for another time.
  const tidy = async () => {
    const { data: removed } = await admin.rpc("take_removed_file_keys", { how_many: 10 });
    const done: string[] = [];
    for (const { id, key } of (removed as { id: string; key: string }[] | null) ?? []) {
      const res = await r2.client.fetch(r2.url(key), { method: "DELETE" }).catch(() => null);
      if (res && (res.ok || res.status === 404)) done.push(id);
    }
    if (done.length) await admin.rpc("forget_removed_files", { done });

    const { data: moving } = await admin.rpc("files_to_move", { how_many: 10 });
    for (const f of (moving as { id: string; old_key: string; path: string; content_type: string }[] | null) ?? []) {
      const copied = await r2.client
        .fetch(r2.url(f.path), { method: "PUT", headers: { "x-amz-copy-source": `/${r2.bucket}/${f.old_key}`, "Content-Type": f.content_type } })
        .catch(() => null);
      if (!copied?.ok) continue;
      const removedOld = await r2.client.fetch(r2.url(f.old_key), { method: "DELETE" }).catch(() => null);
      if (removedOld && (removedOld.ok || removedOld.status === 404)) await admin.rpc("file_moved", { file_id: f.id });
    }
  };

  const savePhoto = async (form: FormData) => {
    const athlete = String(form.get("athlete_id") ?? "");
    const full = form.get("file");
    const small = form.get("small");
    if (!UUID.test(athlete) || !(full instanceof File) || !(small instanceof File)) return reply(400, { error: "The photo wasn't readable." });
    const { data: allowed } = await asUser.rpc("can_change_athlete_photo", { athlete });
    if (allowed !== true) return reply(403, { error: "You can't change this photo." });

    const photos = [];
    for (const [size, file] of [["full", full], ["small", small]] as const) {
      const { side, bytes: most } = PHOTO[size];
      if (file.size > most) return reply(400, { error: "The photo is too large." });
      const bytes = new Uint8Array(await file.arrayBuffer());
      const found = jpegSize(bytes);
      if (found?.width !== side || found.height !== side) return reply(400, { error: "A profile photo must be a 1080 x 1080 JPEG, with its small copy." });
      const id = crypto.randomUUID();
      // The same path as private.file_path gives the row.
      photos.push({ id, bytes, key: `athletes/${athlete.toLowerCase()}/photo-${size}-${id}.jpg` });
    }
    // Both files first, then both rows: until then the photo before stays.
    const stored = await Promise.all(
      photos.map((p) => r2.client.fetch(r2.url(p.key), { method: "PUT", body: p.bytes, headers: { "Content-Type": "image/jpeg" } }).catch(() => null)),
    );
    const error = stored.every((res) => res?.ok)
      ? (
          await admin.rpc("save_athlete_photo", {
            athlete,
            by_user: caller.user!.id,
            full_id: photos[0].id,
            full_bytes: photos[0].bytes.length,
            small_id: photos[1].id,
            small_bytes: photos[1].bytes.length,
          })
        ).error
      : true;
    if (error) {
      await Promise.all(photos.map((p) => r2.client.fetch(r2.url(p.key), { method: "DELETE" }).catch(() => null)));
      return reply(502, { error: "The photo couldn't be stored. Try again in a moment." });
    }
    await tidy().catch(() => {});
    return reply(200, { id: photos[0].id, small_id: photos[1].id });
  };

  const type = req.headers.get("Content-Type") ?? "";
  if (type.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return reply(400, { error: "The picture wasn't readable." });
    }
    if (form.has("athlete_id")) return await savePhoto(form);
    const file = form.get("file");
    const callId = String(form.get("call_id") ?? "");
    const taskId = String(form.get("task_id") ?? "");
    const bugId = String(form.get("bug_report_id") ?? "");
    const itemId = String(form.get("item_id") ?? "");
    const socialId = String(form.get("social_post_id") ?? "");
    if (!(file instanceof File)) return reply(400, { error: "No picture was sent." });
    const name = (file.name || "picture").slice(0, 200);
    // A picture keeps its own type; a document on a bug report or task gets the one for its extension.
    const takesDocuments = UUID.test(bugId) || UUID.test(taskId);
    const contentType = TYPES.includes(file.type) ? file.type : takesDocuments ? documentType(name) : null;
    if (!contentType) {
      return reply(400, {
        error: takesDocuments
          ? "Only pictures (JPEG, PNG, WebP, GIF) and PDF, Excel, CSV, Word or text files can be added."
          : "Only JPEG, PNG, WebP and GIF pictures can be added.",
      });
    }
    if (file.size > MAX_BYTES) return reply(400, { error: `${TYPES.includes(contentType) ? "The picture" : "The file"} is too large: 10 MB at most.` });
    if ([callId, taskId, bugId, itemId, socialId].filter((id) => UUID.test(id)).length !== 1) return reply(400, { error: "Say which call, task, bug report, item or post the picture is for." });

    const { data: row, error } = await asUser
      .from("files")
      .insert({
        call_id: callId || null,
        task_id: taskId || null,
        bug_report_id: bugId || null,
        item_id: itemId || null,
        social_post_id: socialId || null,
        name,
        content_type: contentType,
        size_bytes: file.size,
        uploaded_by: caller.user.id,
      })
      .select("id, path")
      .single();
    // P0001 is one of our own explanations, e.g. "A post has at most 20 pictures."
    if (error || !row) return reply(403, { error: error?.code === "P0001" ? error.message : `You can't add ${TYPES.includes(contentType) ? "pictures" : "files"} here.` });

    const put = await r2.client
      .fetch(r2.url(row.path), { method: "PUT", body: await file.arrayBuffer(), headers: { "Content-Type": contentType } })
      .catch(() => null);
    if (!put?.ok) {
      // No file, no row. Removing the row also queues the id for deletion, which does no harm.
      await admin.from("files").delete().eq("id", row.id);
      return reply(502, { error: `${TYPES.includes(contentType) ? "The picture" : "The file"} couldn't be stored. Try again in a moment.` });
    }
    // An item has one front image: the one before is removed (and its file deleted from R2 by the tidy-up).
    if (itemId) await admin.from("files").delete().eq("item_id", itemId).neq("id", row.id);
    await tidy().catch(() => {});
    return reply(200, { id: row.id });
  }

  let body: { action?: string; ids?: unknown; download?: unknown; from_post?: unknown; to_post?: unknown; to_task?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "The request wasn't readable." });
  }
  if (body.action === "item_pictures") {
    const wanted = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 10) : [];
    // As the user, and items' images only.
    const { data: files, error } = wanted.length
      ? await asUser.from("files").select("id, path, old_key, content_type").not("item_id", "is", null).in("id", wanted)
      : { data: [], error: null };
    if (error) return reply(400, { error: error.message });
    const pictures: Record<string, { type: string; data: string }> = {};
    await Promise.all(
      (files ?? []).map(async (f) => {
        const res = await r2.client.fetch(r2.url(f.old_key ?? f.path)).catch(() => null);
        if (res?.ok) pictures[f.id] = { type: f.content_type, data: Buffer.from(await res.arrayBuffer()).toString("base64") };
      }),
    );
    return reply(200, { pictures });
  }
  if (body.action === "copy" && body.to_task !== undefined) {
    const to = String(body.to_task);
    const wanted = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, 50) : [];
    if (!UUID.test(to)) return reply(400, { error: "Say which task to copy the files to." });
    const copies: Record<string, string> = {};
    const failed: string[] = [];
    // As the user: only files of tasks they see, onto a task they may add files to.
    const { data: files, error } = wanted.length
      ? await asUser.from("files").select("id, path, old_key, name, content_type, size_bytes").not("task_id", "is", null).in("id", wanted)
      : { data: [], error: null };
    if (error) return reply(400, { error: error.message });
    await Promise.all(
      (files ?? []).map(async ({ id, path, old_key, ...file }) => {
        const { data: row } = await asUser.from("files").insert({ ...file, task_id: to, uploaded_by: caller.user!.id }).select("id, path").single();
        const copied = row && (await r2.client
          .fetch(r2.url(row.path), { method: "PUT", headers: { "x-amz-copy-source": `/${r2.bucket}/${old_key ?? path}`, "Content-Type": file.content_type } })
          .catch(() => null));
        if (copied?.ok) copies[id] = row.id;
        else {
          failed.push(file.name);
          if (row) await admin.from("files").delete().eq("id", row.id);
        }
      }),
    );
    return reply(200, { copies, failed });
  }
  if (body.action === "copy") {
    const [from, to] = [String(body.from_post ?? ""), String(body.to_post ?? "")];
    if (!UUID.test(from) || !UUID.test(to)) return reply(400, { error: "Say which post to copy the pictures from and to." });
    const { data: pictures, error } = await asUser
      .from("files")
      .select("path, name, content_type, size_bytes")
      .eq("social_post_id", from)
      .order("sort_order");
    if (error) return reply(400, { error: error.message });
    // One after the other, so they keep their order.
    for (const { path, ...picture } of pictures ?? []) {
      const { data: row, error: refused } = await asUser
        .from("files")
        .insert({ ...picture, social_post_id: to, uploaded_by: caller.user.id })
        .select("id, path")
        .single();
      if (refused || !row) return reply(403, { error: refused?.code === "P0001" ? refused.message : "You can't add pictures here." });
      const copied = await r2.client
        .fetch(r2.url(row.path), { method: "PUT", headers: { "x-amz-copy-source": `/${r2.bucket}/${path}`, "Content-Type": picture.content_type } })
        .catch(() => null);
      if (!copied?.ok) {
        await admin.from("files").delete().eq("id", row.id);
        return reply(502, { error: "Some pictures couldn't be copied. Add the missing ones by hand." });
      }
    }
    return reply(200, { copied: pictures?.length ?? 0 });
  }
  if (body.action !== "links") return reply(400, { error: "Unknown action." });
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((id): id is string => typeof id === "string" && UUID.test(id)))].slice(0, 100) : [];
  if (!ids.length) return reply(200, { links: {} });

  const { data: rows, error } = await asUser.from("files").select("id, path, old_key, name, content_type").in("id", ids);
  if (error) return reply(400, { error: error.message });
  const links: Record<string, string> = {};
  // A file not moved into its folder yet is still under its old key. A document is downloaded under its own name.
  for (const { id, path, old_key, name, content_type } of rows ?? []) {
    const download = TYPES.includes(content_type) && body.download !== true
      ? ""
      : `&response-content-disposition=${encodeURIComponent(`attachment; filename*=UTF-8''${encodeURIComponent(name)}`)}`;
    const signed = await r2.client.sign(`${r2.url(old_key ?? path)}?X-Amz-Expires=${LINK_SECONDS}${download}`, { aws: { signQuery: true } });
    links[id] = signed.url;
  }
  // The small photos of athletes going to an event, for other athletes.
  const missing = ids.filter((id) => !links[id]);
  if (missing.length) {
    const { data: going } = await asUser.rpc("going_photo_paths", { ids: missing });
    for (const { id, path } of (going as { id: string; path: string }[] | null) ?? []) {
      links[id] = (await r2.client.sign(`${r2.url(path)}?X-Amz-Expires=${LINK_SECONDS}`, { aws: { signQuery: true } })).url;
    }
  }
  await tidy().catch(() => {});
  return reply(200, { links });
});
