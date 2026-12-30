import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useNotice } from "../../components/Notice";
import { Count, DateTime, loadingState } from "../../components/ui";
import { keys, useDashboardNotes, type Mention, type Note } from "../../data/queries";
import { DbError, messageOf, supabase } from "../../lib/supabase";
import { NoteBody } from "../notes/mentions";
import { noteSubject } from "./noteSubject";
import { DashSection } from "./Section";

// A note on the Dashboard: who wrote it, on what, what it says and when. Reply opens the page it's on with its Notes box
// ready, tagging the note's author (see NotesSection).
function NoteRow({ note, role, action }: { note: Note; role: string; action: ReactNode }) {
  const { to, kind, name } = noteSubject(note, role);
  return (
    <li className="dash-row dash-note">
      <div>
        <p>
          <strong>{note.author_name ?? note.author?.email ?? "Someone"}</strong> on <Link to={to}>{name ?? kind}</Link>
          {note.from_factory && <span className="status tone-accent">Factory</span>}
          {note.admins_only && <span className="status tone-muted">Admins only</span>}
        </p>
        <NoteBody note={note} />
        <span className="muted small">
          <DateTime value={note.created_at} />
        </span>
      </div>
      <span className="dash-row-actions">
        <Link to={`${to}?reply=${note.id}`} className="button small" title="Answer on the page this note is on">
          Reply
        </Link>
        {action}
      </span>
    </li>
  );
}

// A note someone tagged this person in, until they tick it off with Done.
export function MentionRow({ note }: { note: Note }) {
  const { role } = useSignedIn();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const done = useMutation({
    mutationFn: async (noteId: string) => {
      const { error } = await supabase.rpc("mention_done", { note_id: noteId });
      if (error) throw new DbError(error);
    },
    onMutate: (noteId) => queryClient.setQueryData<Mention[]>(keys.myMentions, (shown) => shown?.filter((m) => m.note_id !== noteId)),
    onError: (error) => notify("error", `Couldn't tick off the mention: ${messageOf(error)}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.myMentions }),
  });
  return (
    <NoteRow
      note={note}
      role={role}
      action={
        <button type="button" className="link-button" onClick={() => done.mutate(note.id)} title="Take it off your Dashboard">
          Done
        </button>
      }
    />
  );
}

// How many notes show before View all.
const NOTES_FIRST = 3;

// Notes this user hasn't hidden yet, newest first, each with the contact, organization, athlete, factory, order, lead or task
// it's about. The newest 50 are shown; hiding one brings in the next. Admins see every note; factory, Marketing and
// Designer users see the notes they can read (their orders; athletes, projects and tasks; their tasks), not their own.
export function DashboardNotes() {
  const { userId, role } = useSignedIn();
  const notes = useDashboardNotes(role === "admin" ? undefined : userId);
  const queryClient = useQueryClient();
  const { notify } = useNotice();

  // Notes hidden here: kept out even if a reload that started before the hiding was saved brings one back (that used
  // to show a hidden note again, and hiding it twice failed).
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [showAll, setShowAll] = useState(false);

  // Hides a note from this user's Dashboard at once; the note stays on the page it was added to.
  const dismiss = useMutation({
    mutationFn: async (id: string) => {
      // Already hidden (e.g. from another tab) is fine: nothing to add.
      const { error } = await supabase.from("note_dismissals").upsert({ note_id: id }, { onConflict: "user_id,note_id", ignoreDuplicates: true });
      if (error && error.code !== "23505") throw new DbError(error);
    },
    // Gone from the list at once; a reload already under way is stopped, then the list is loaded again, which
    // brings in the next note.
    onMutate: async (id) => {
      setHidden((ids) => new Set(ids).add(id));
      await queryClient.cancelQueries({ queryKey: keys.dashboardNotes });
    },
    onError: (error, id) => {
      setHidden((ids) => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
      notify("error", `Couldn't hide the note: ${messageOf(error)}`);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.dashboardNotes }),
  });

  const waiting = loadingState([notes]);
  if (waiting) return <DashSection title="Notes">{waiting}</DashSection>;

  const loaded = notes.data!.notes.filter((n) => !hidden.has(n.id));
  const total = notes.data!.total - (notes.data!.notes.length - loaded.length);
  const visible = showAll ? loaded : loaded.slice(0, NOTES_FIRST);

  return (
    <DashSection title={<>Notes <Count n={total} /></>}>
      {visible.length ? (
        <ul>
          {visible.map((n) => (
            <NoteRow
              key={n.id}
              note={n}
              role={role}
              action={
                <button type="button" className="icon-btn" aria-label="Hide this note from the Dashboard" title="Hide from the Dashboard" onClick={() => dismiss.mutate(n.id)}>
                  ×
                </button>
              }
            />
          ))}
        </ul>
      ) : (
        total === 0 && <p className="empty">No new notes. {role === "admin" ? "Notes" : "Notes others add"} on the pages you can see appear here until you hide them.</p>
      )}
      {!showAll && loaded.length > visible.length && (
        <button type="button" className="link-button dash-more" onClick={() => setShowAll(true)}>
          View all ({total})
        </button>
      )}
      {showAll && total > loaded.length && (
        <p className="dash-foot">
          The newest {loaded.length} of {total}. Hide some to see older ones.
        </p>
      )}
    </DashSection>
  );
}
