// Pictures in formatted text, kept in Cloudflare R2 (private: nothing in the bucket is public).
//
//   upload  a form with `file` and `call_id`, `task_id` or `bug_report_id`: adds the picture's row as the signed-in user, so the
//           database decides whether they may (see the files migration), then puts the file in R2 under its id.
//   links   JSON { action: "links", ids: [...] }: a link for each picture the user may see, valid for an hour.
//           Pictures they may not see are left out.
// Each call also deletes from R2 a few files whose rows were removed (private.removed_files): pictures taken out of
// their text, and those of deleted calls and tasks (see the remove_unused_pictures migration).
//
// It needs these secrets on the project (scripts/set-r2-secrets.mjs sets them): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY and R2_BUCKET. The R2 keys never reach the browser.
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1";

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 10 * 1024 * 1024;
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
    url: (id: string) => `https://${account}.r2.cloudflarestorage.com/${bucket}/${id}`,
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

  // Deletes from R2 a few of the files whose rows are gone. One that fails stays on the list for another time.
  const tidy = async () => {
    const { data: ids } = await admin.rpc("take_removed_files", { how_many: 10 });
    const done: string[] = [];
    for (const id of (ids as string[] | null) ?? []) {
      const res = await r2.client.fetch(r2.url(id), { method: "DELETE" }).catch(() => null);
      if (res && (res.ok || res.status === 404)) done.push(id);
    }
    if (done.length) await admin.rpc("forget_removed_files", { done });
  };

  const type = req.headers.get("Content-Type") ?? "";
  if (type.startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return reply(400, { error: "The picture wasn't readable." });
    }
    const file = form.get("file");
    const callId = String(form.get("call_id") ?? "");
    const taskId = String(form.get("task_id") ?? "");
    const bugId = String(form.get("bug_report_id") ?? "");
    if (!(file instanceof File)) return reply(400, { error: "No picture was sent." });
    if (!TYPES.includes(file.type)) return reply(400, { error: "Only JPEG, PNG, WebP and GIF pictures can be added." });
    if (file.size > MAX_BYTES) return reply(400, { error: "The picture is too large: 10 MB at most." });
    if ([callId, taskId, bugId].filter((id) => UUID.test(id)).length !== 1) return reply(400, { error: "Say which call, task or bug report the picture is for." });

    const { data: row, error } = await asUser
      .from("files")
      .insert({
        call_id: callId || null,
        task_id: taskId || null,
        bug_report_id: bugId || null,
        name: (file.name || "picture").slice(0, 200),
        content_type: file.type,
        size_bytes: file.size,
        uploaded_by: caller.user.id,
      })
      .select("id")
      .single();
    if (error || !row) return reply(403, { error: "You can't add pictures here." });

    const put = await r2.client
      .fetch(r2.url(row.id), { method: "PUT", body: await file.arrayBuffer(), headers: { "Content-Type": file.type } })
      .catch(() => null);
    if (!put?.ok) {
      // No file, no row. Removing the row also queues the id for deletion, which does no harm.
      await admin.from("files").delete().eq("id", row.id);
      return reply(502, { error: "The picture couldn't be stored. Try again in a moment." });
    }
    await tidy().catch(() => {});
    return reply(200, { id: row.id });
  }

  let body: { action?: string; ids?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "The request wasn't readable." });
  }
  if (body.action !== "links") return reply(400, { error: "Unknown action." });
  const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((id): id is string => typeof id === "string" && UUID.test(id)))].slice(0, 100) : [];
  if (!ids.length) return reply(200, { links: {} });

  const { data: rows, error } = await asUser.from("files").select("id").in("id", ids);
  if (error) return reply(400, { error: error.message });
  const links: Record<string, string> = {};
  for (const { id } of rows ?? []) {
    const signed = await r2.client.sign(`${r2.url(id)}?X-Amz-Expires=${LINK_SECONDS}`, { aws: { signQuery: true } });
    links[id] = signed.url;
  }
  await tidy().catch(() => {});
  return reply(200, { links });
});
