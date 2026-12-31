import { useQuery } from "@tanstack/react-query";
import type { Tables } from "../lib/database.types";
import { DbError, supabase, unwrap } from "../lib/supabase";
import { keys } from "./keys";

// Notes, @ mentions, and the history of leads, tasks, bug reports, projects and social posts.

// The records whose changes are kept in record_events: one column each.
export type HistorySubject = "lead_id" | "task_id" | "bug_report_id" | "project_id" | "social_post_id";

export type RecordEvent = Pick<Tables<"record_events">, "id" | "action" | "changed_at" | "changed_by_name"> & {
  changes: Record<string, { from?: unknown; to?: unknown }>;
  author: { email: string | null } | null;
};

export type Note = Pick<
  Tables<"notes">,
  "id" | "contact_id" | "athlete_id" | "factory_id" | "organization_id" | "order_id" | "lead_id" | "task_id" | "bug_report_id" | "project_id" | "social_post_id" | "body" | "created_at" | "created_by" | "author_name" | "from_factory" | "admins_only"
> & {
  author: { email: string | null } | null;
  // The name of what the note is about, so the Dashboard needn't load every contact, athlete, organization and factory.
  contact: { first_name: string; last_name: string } | null;
  athlete: { first_name: string; last_name: string } | null;
  organization: { name: string } | null;
  factory: { name: string } | null;
  order: { margen_order_id: string } | null;
  lead: { first_name: string; last_name: string } | null;
  task: { title: string; number: number } | null;
  bug: { title: string; number: number } | null;
  project: { name: string } | null;
  social: { title: string } | null;
  // The people tagged with @ in it, by the name it shows.
  mentions?: { user_id: string; mentioned_name: string }[];
  // The pictures added with it (a task's notes only).
  pictures?: { id: string; name: string; sort_order: number | null }[];
};

// The columns that say what a note is about; a note has exactly one of them.
export type NoteSubject =
  | "contact_id"
  | "athlete_id"
  | "factory_id"
  | "organization_id"
  | "order_id"
  | "lead_id"
  | "task_id"
  | "bug_report_id"
  | "project_id"
  | "social_post_id";

// A lead's, task's or bug report's history, newest first.
export function useRecordHistory(column: HistorySubject, id: string) {
  return useQuery({
    queryKey: keys.recordHistory(column, id),
    queryFn: async (): Promise<RecordEvent[]> =>
      unwrap(
        await supabase
          .from("record_events")
          .select("id, action, changes, changed_at, changed_by_name, author:profiles(email)")
          .eq(column, id)
          .order("changed_at", { ascending: false }),
      ) as unknown as RecordEvent[],
  });
}

// Newest notes first, with who wrote them. The foreign key is named because notes also
// reach profiles through note_dismissals, which makes a bare "profiles" ambiguous.
const NOTE_COLUMNS =
  "id, contact_id, athlete_id, factory_id, organization_id, order_id, lead_id, task_id, bug_report_id, project_id, social_post_id, body, created_at, created_by, author_name, from_factory, admins_only, author:profiles!notes_created_by_fkey(email), contact:contacts(first_name, last_name), athlete:athletes(contact:contacts(first_name, last_name)), organization:organizations(name), factory:factories(name), order:orders(margen_order_id), lead:leads(first_name, last_name), task:tasks(title, number), bug:bug_reports(title, number), project:projects(name), social:social_posts(title), mentions:note_mentions(user_id, mentioned_name), pictures:files(id, name, sort_order)";

// A note's athlete comes with their contact, which holds the name.
type NoteRow = Omit<Note, "athlete"> & { athlete: { contact: { first_name: string; last_name: string } | null } | null };
const athleteNamed = ({ athlete, ...note }: NoteRow): Note => ({ ...note, athlete: athlete?.contact ?? null });

// The Dashboard's notes: the newest 50 this user hasn't hidden, and how many that leaves in all. A note's
// dismissals are only this user's own (the access rules show no others), so "none" means they haven't hidden it.
const DASHBOARD_NOTES = 50;

// `notBy` leaves out one person's own notes (everyone but admins, who see every note as before). The access rules
// decide which notes each person can read at all.
export function useDashboardNotes(notBy?: string) {
  return useQuery({
    queryKey: keys.dashboardNotes,
    queryFn: async (): Promise<{ notes: Note[]; total: number }> => {
      let query = supabase
        .from("notes")
        .select(`${NOTE_COLUMNS}, note_dismissals!left(note_id)`, { count: "exact" })
        .is("note_dismissals", null);
      if (notBy) query = query.or(`created_by.is.null,created_by.neq.${notBy}`);
      const { data, count, error } = await query
        .order("created_at", { ascending: false })
        .limit(DASHBOARD_NOTES)
        .overrideTypes<NoteRow[], { merge: false }>();
      if (error) throw new DbError(error);
      return { notes: data.map(athleteNamed), total: count ?? 0 };
    },
  });
}

// The notes the signed-in person is tagged in and hasn't ticked off, newest first, for Mentions on their Dashboard.
export type Mention = { note_id: string; created_at: string; note: Note };

export function useMyMentions(userId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: keys.myMentions,
    queryFn: async (): Promise<Mention[]> => {
      const { data, error } = await supabase
        .from("note_mentions")
        .select(`note_id, created_at, note:notes(${NOTE_COLUMNS})`)
        .eq("user_id", userId)
        .is("done_at", null)
        .order("created_at", { ascending: false })
        .limit(30)
        .overrideTypes<{ note_id: string; created_at: string; note: NoteRow | null }[], { merge: false }>();
      if (error) throw new DbError(error);
      return data.flatMap((m) => (m.note ? [{ note_id: m.note_id, created_at: m.created_at, note: athleteNamed(m.note) }] : []));
    },
  });
}

// Who can be tagged with @ on a note about this record (see mentionable_people): admins, and the Marketing and
// Designer users who can read it. Only asked for by those who can tag.
export function useMentionable(column: NoteSubject, id: string, adminsOnly: boolean, enabled: boolean) {
  return useQuery({
    queryKey: keys.mentionable(column, id, adminsOnly),
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.rpc("mentionable_people", { subject: column, subject_id: id, admins_only: adminsOnly })),
  });
}

// The notes about one record, e.g. useNotesAbout("order_id", order.id), newest first.
export function useNotesAbout(column: NoteSubject, id: string) {
  return useQuery({
    queryKey: keys.notesAbout(column, id),
    queryFn: async (): Promise<Note[]> =>
      unwrap(await supabase.from("notes").select(NOTE_COLUMNS).eq(column, id).order("created_at", { ascending: false })).map(athleteNamed),
  });
}

// How many notes are about any of these records, for a delete's confirmation.
export async function countNotes(column: NoteSubject, ids: string[]) {
  const { count, error } = await supabase.from("notes").select("id", { count: "exact", head: true }).in(column, ids);
  if (error) throw new DbError(error);
  return count ?? 0;
}
