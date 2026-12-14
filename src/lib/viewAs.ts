import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../config";

// View as: an admin opens the app in a new tab as another user, read only, for up to 30 minutes (the view-as function
// and the view_as migration). That tab keeps the user's sign-in in its own sessionStorage, under its own name, so the
// admin's sign-in in their other tabs is never touched.

const KEY = "margen-view-as";
export const VIEW_AS_AUTH_KEY = "margen-view-as-auth";
// The address that opens a View as tab: the app reads it at start (startViewAs).
const PARAM = "view-as";

export type ViewAs = { name: string; role: string; expiresAt: string };

export function readViewAs(): ViewAs | null {
  try {
    const saved = sessionStorage.getItem(KEY);
    return saved ? (JSON.parse(saved) as ViewAs) : null;
  } catch {
    return null;
  }
}

export function forgetViewAs() {
  try {
    sessionStorage.removeItem(KEY);
    sessionStorage.removeItem(VIEW_AS_AUTH_KEY);
  } catch {
    // Nothing kept: nothing to forget.
  }
}

// Opens a new tab that will view the app as this user.
export function openViewAs(userId: string) {
  window.open(`${window.location.pathname}?${PARAM}=${encodeURIComponent(userId)}#/`, "_blank");
}

// Run first thing in a View as tab: asks the view-as function, as the signed-in admin, to sign in as the user, keeps
// that sign-in in this tab only, and reloads the app as them. Returns an error message if the view couldn't open,
// null when there's nothing to start (an ordinary tab).
export async function startViewAs(): Promise<string | null> {
  const userId = new URLSearchParams(window.location.search).get(PARAM);
  if (!userId) return null;
  const clean = `${window.location.pathname}#/`;
  if (readViewAs()) {
    window.history.replaceState(null, "", clean);
    return null;
  }
  // The admin's own sign-in, from the other tabs.
  const { supabase } = await import("./supabase");
  const { data, error } = await supabase.functions.invoke("view-as", { body: { action: "start", user_id: userId } });
  if (error || !data?.access_token) {
    let message = "Couldn't open the view.";
    try {
      const body = await (error as { context?: Response } | null)?.context?.json();
      if (body?.error) message = body.error;
    } catch {
      // Keep the general message.
    }
    return message;
  }
  const tab = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { storage: window.sessionStorage, storageKey: VIEW_AS_AUTH_KEY, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error: sessionError } = await tab.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
  if (sessionError) return sessionError.message;
  sessionStorage.setItem(KEY, JSON.stringify({ name: data.name, role: data.role, expiresAt: data.expires_at } satisfies ViewAs));
  window.location.replace(clean);
  return "";
}
