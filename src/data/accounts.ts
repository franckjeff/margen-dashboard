import { useQuery } from "@tanstack/react-query";
import type { Role } from "../lib/constants";
import type { Json, Tables } from "../lib/database.types";
import { DbError, supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";
import { allRows, withPerson } from "./shared";

// The signed-in user, everyone's accounts, and what Settings shows: emails, status colors, app errors and bug reports.

// disabled: an admin disabled the account; it keeps its profile but has no access.
// mustChangePassword: they still have the temporary password from their welcome email.
// athleteId: the athlete an admin linked the account to: an Athlete account's, or a Marketing user who also races.
export type Profile = { role: Role | null; athleteId: string | null; automation: boolean; firstName: string | null; disabled: boolean; mustChangePassword: boolean };

export type User = Pick<Tables<"profiles">, "id" | "email" | "first_name" | "last_name" | "muted_email_kinds" | "automation" | "works_for" | "factory_id" | "organization_id" | "athlete_id" | "contact_id" | "created_at" | "disabled_at"> & {
  role: Role;
  last_sign_in_at: string | null;
  // When they last had the app open, or else last signed in (admins only; null for people who never signed in).
  last_seen_at: string | null;
};

// The signed-in user's access level and first name. A missing profile row means no access.
export function useProfile(userId: string) {
  return useQuery({
    queryKey: keys.profile(userId),
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase.from("profiles").select("role, athlete_id, automation, first_name, disabled_at, must_change_password").eq("id", userId).maybeSingle();
      if (error) throw new DbError(error);
      return { role: (data?.role as Role | undefined) ?? null, athleteId: data?.athlete_id ?? null, automation: data?.automation ?? false, firstName: data?.first_name ?? null, disabled: Boolean(data?.disabled_at), mustChangePassword: data?.must_change_password ?? false };
    },
  });
}

// How the signed-in user arranged their Dashboard (see features/dashboard/layout.ts); null for the usual layout.
export function useDashboardLayout(userId: string) {
  return useQuery({
    queryKey: keys.dashboardLayout(userId),
    queryFn: async (): Promise<Json | null> => {
      const { data, error } = await supabase.from("profiles").select("dashboard_layout").eq("id", userId).maybeSingle();
      if (error) throw new DbError(error);
      return data?.dashboard_layout ?? null;
    },
  });
}

// Bug reports, newest first: every one for admins, their own for everyone else.
export type BugReport = Tables<"bug_reports">;

export function useBugReports() {
  return useQuery({
    queryKey: keys.bugReports,
    queryFn: async (): Promise<BugReport[]> => allRows((from, to) => supabase.from("bug_reports").select("*").order("created_at", { ascending: false }).order("id").range(from, to)),
  });
}

// The app errors the person who reported a bug ran into in the day before they reported it, and the hour after. Admins only.
export type BugError = Pick<Tables<"app_errors">, "id" | "kind" | "message" | "page" | "count" | "last_seen_at">;

export function useBugErrors(bug: BugReport) {
  return useQuery({
    queryKey: keys.bugErrors(bug.id),
    enabled: Boolean(bug.reported_by),
    queryFn: async (): Promise<BugError[]> => {
      const reported = new Date(bug.created_at).getTime();
      return unwrap(
        await supabase
          .from("app_errors")
          .select("id, kind, message, page, count, last_seen_at")
          .eq("user_id", bug.reported_by!)
          .gte("last_seen_at", new Date(reported - 24 * 60 * 60 * 1000).toISOString())
          .lte("created_at", new Date(reported + 60 * 60 * 1000).toISOString())
          .order("last_seen_at", { ascending: false })
          .limit(20),
      );
    },
  });
}
const APP_ERROR_COLUMNS = "id, kind, message, detail, page, user_agent, user_email, user_role, count, created_at, last_seen_at";
export type AppError = Omit<Tables<"app_errors">, "user_id">;

// Errors users hit in the last 90 days, most recent first. Only admins can read them.
export function useAppErrors() {
  return useQuery({
    queryKey: keys.appErrors,
    queryFn: async (): Promise<AppError[]> =>
      unwrap(await supabase.from("app_errors").select(APP_ERROR_COLUMNS).order("last_seen_at", { ascending: false }).limit(200)),
  });
}

export type Email = Tables<"email_outbox"> & {
  order: { id: string; margen_order_id: string } | null;
  request: { id: string; organization_name: string } | null;
  lead: { id: string; first_name: string; last_name: string; organization_name: string | null } | null;
  note: {
    id: string;
    athlete: { id: string; first_name: string; last_name: string } | null;
    order: { id: string; margen_order_id: string } | null;
  } | null;
  task: { id: string; title: string; number: number } | null;
  project: { id: string; name: string } | null;
  bug: { id: string; title: string; number: number } | null;
  // Admins see only the meetings they're in, so other meetings show by kind alone.
  meeting: { id: string; title: string } | null;
};

// Admins only: the latest emails in the outbox, with what each one is about.
export function useEmails() {
  return useQuery({
    queryKey: keys.emails,
    queryFn: async (): Promise<Email[]> =>
      unwrap(
        await supabase
          .from("email_outbox")
          .select(
            "*, order:orders(id, margen_order_id), request:order_requests(id, organization_name), lead:leads(id, first_name, last_name, organization_name), note:notes(id, athlete:athletes(id, contact:contacts(first_name, last_name)), order:orders(id, margen_order_id)), task:tasks(id, title, number), project:projects(id, name), bug:bug_reports(id, title, number), meeting:meeting_proposals(id, title)",
          )
          .order("created_at", { ascending: false })
          .limit(500),
      ).map((e) => ({ ...e, note: e.note && { ...e.note, athlete: e.note.athlete && withPerson(e.note.athlete) } })),
  });
}
export type EmailSettings = Tables<"email_settings">;

// Admins only: how sending behaves on this project (off, test redirect or live).
export function useEmailSettings() {
  return useQuery({
    queryKey: keys.emailSettings,
    queryFn: async (): Promise<EmailSettings | null> => {
      const { data, error } = await supabase.from("email_settings").select("*").maybeSingle();
      if (error) throw new DbError(error);
      return data;
    },
  });
}

// Badge colors admins chose on the Status colors page, read by everyone signed in.
// "order:new" -> "#ffa94d"; a status that isn't listed keeps the app's built-in color.
export type StatusColors = Record<string, string>;
export const statusColorKey = (status: string) => `order:${status}`;

export function useStatusColors() {
  return useQuery({
    queryKey: keys.statusColors,
    queryFn: async (): Promise<StatusColors> => {
      const { data, error } = await supabase.from("status_colors").select("status, background");
      if (error) throw new DbError(error);
      return Object.fromEntries(data.map((c) => [statusColorKey(c.status), c.background]));
    },
    // They rarely change; a badge doesn't need to refetch them on every page.
    staleTime: 5 * 60_000,
  });
}
export type Scrapbook = { body: string; updated_at: string };

// The signed-in user's scrapbook, or null before they first write in it. Nobody else's is visible to them.
export function useScrapbook() {
  return useQuery({
    queryKey: keys.scrapbook,
    queryFn: async (): Promise<Scrapbook | null> => {
      const { data, error } = await supabase.from("scrapbooks").select("body, updated_at").maybeSingle();
      if (error) throw new DbError(error);
      return data;
    },
  });
}

// Every account, with when it last signed in. Sign-in times live in Supabase's auth records;
// the user_last_sign_ins database function returns them to admins only.
export function useUsers({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.users,
    enabled,
    queryFn: async (): Promise<User[]> => {
      const [users, signIns, presence] = await Promise.all([
        supabase.from("profiles").select("id, email, first_name, last_name, muted_email_kinds, role, automation, works_for, factory_id, organization_id, athlete_id, contact_id, created_at, disabled_at").order("email"),
        supabase.rpc("user_last_sign_ins"),
        supabase.from("user_presence").select("user_id, last_seen_at"),
      ]);
      const lastSignIn = new Map(unwrap(signIns).map((s) => [s.id, s.last_sign_in_at]));
      const lastSeen = new Map(unwrap(presence).map((p) => [p.user_id, p.last_seen_at]));
      // Being seen in the app is only noted since 15 December 2026, so a sign-in since counts too.
      const latest = (a: string | null | undefined, b: string | null | undefined) => (!a ? (b ?? null) : !b ? a : a > b ? a : b);
      return unwrap(users).map((u) => ({
        ...u,
        role: u.role as Role,
        last_sign_in_at: lastSignIn.get(u.id) ?? null,
        last_seen_at: latest(lastSeen.get(u.id), lastSignIn.get(u.id)),
      }));
    },
  });
}
