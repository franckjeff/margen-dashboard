// View as: lets an admin see the app as another user does, read only, without their password. Only admins may start
// one, and never as another admin.
//
//   start  { action: "start", user_id }  signs in as that user on the admin's behalf (a one-time sign-in link that's
//          used here at once, so no email goes out), records the session in view_as_sessions for 30 minutes, puts the
//          user's "last signed in" back as it was, and returns the session for the app's View as tab.
//   stop   { action: "stop" }  called with the View as session itself: marks it ended and signs it out.
//
// While a View as session is recorded, the database refuses every change it asks for, and once it has ended or passed
// its 30 minutes, every request (see the view_as migration).
import { createClient } from "npm:@supabase/supabase-js@2";

const MINUTES = 30;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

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

const nameOf = (p: { first_name: string | null; last_name: string | null; email: string | null }) =>
  [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || p.email || "Someone";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { autoRefreshToken: false, persistSession: false } });
  const token = req.headers.get("Authorization")?.replace(/^Bearer /i, "") ?? "";
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller.user) return reply(401, { error: "Sign in again, then try once more." });

  let body: { action?: string; user_id?: string };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "The request wasn't readable." });
  }

  if (body.action === "stop") {
    const sid = sessionOf(token);
    if (!sid) return reply(400, { error: "That isn't a View as session." });
    const { data: view } = await admin.from("view_as_sessions").select("id").eq("session_id", sid).maybeSingle();
    if (!view) return reply(400, { error: "That isn't a View as session." });
    await admin.from("view_as_sessions").update({ stopped_at: new Date().toISOString() }).eq("id", view.id).is("stopped_at", null);
    await admin.auth.admin.signOut(token, "local").catch(() => null);
    return reply(200, { stopped: true });
  }

  if (body.action !== "start") return reply(400, { error: "Choose start or stop." });

  // Only a real admin session: never one that is itself a View as.
  const { data: me } = await admin.from("profiles").select("role, disabled_at, first_name, last_name, email").eq("id", caller.user.id).maybeSingle();
  if (me?.role !== "admin" || me.disabled_at) return reply(403, { error: "Only admins can view as someone else." });
  const mySession = sessionOf(token);
  if (mySession) {
    const { data: nested } = await admin.from("view_as_sessions").select("id").eq("session_id", mySession).maybeSingle();
    if (nested) return reply(403, { error: "Stop this View as first." });
  }

  const userId = body.user_id ?? "";
  if (userId === caller.user.id) return reply(400, { error: "That's you." });
  const { data: target } = await admin.from("profiles").select("id, role, email, first_name, last_name").eq("id", userId).maybeSingle();
  if (!target) return reply(404, { error: "That user doesn't exist any more." });
  if (!target.role) return reply(400, { error: "That account has no access level yet, so there's nothing to see." });
  if (target.role === "admin") return reply(400, { error: "You can't view as another admin." });

  const { data: account } = await admin.auth.admin.getUserById(userId);
  if (!account.user?.email) return reply(400, { error: "That account has no email to sign in with." });
  const lastSignIn = account.user.last_sign_in_at ?? null;

  // A one-time sign-in link, used straight away here: nothing is emailed.
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: account.user.email });
  const hash = link?.properties?.hashed_token;
  if (linkError || !hash) return reply(400, { error: `Couldn't open the view: ${linkError?.message ?? "no sign-in link"}` });
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: signedIn, error: otpError } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: hash });
  const session = signedIn?.session;
  const sid = session ? sessionOf(session.access_token) : null;
  if (otpError || !session || !sid) return reply(400, { error: `Couldn't open the view: ${otpError?.message ?? "no session"}` });

  const expires = new Date(Date.now() + MINUTES * 60_000).toISOString();
  const { error: logError } = await admin.from("view_as_sessions").insert({
    session_id: sid,
    viewer_id: caller.user.id,
    viewer_name: nameOf(me),
    target_id: userId,
    target_name: nameOf(target),
    target_role: target.role,
    expires_at: expires,
  });
  if (logError) {
    // Without the record the session wouldn't be read only: end it.
    await admin.auth.admin.signOut(session.access_token, "local").catch(() => null);
    return reply(500, { error: `Couldn't open the view: ${logError.message}` });
  }
  await admin.rpc("keep_last_sign_in", { who: userId, was: lastSignIn });

  return reply(200, {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: expires,
    name: nameOf(target),
    role: target.role,
  });
});
