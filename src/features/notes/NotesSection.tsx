import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Count, DateTime } from "../../components/ui";
import { useNotice } from "../../components/Notice";
import { expectRows, useDbAction } from "../../data/mutations";
import { useMentionable, useNotesAbout, type Note, type NoteSubject } from "../../data/queries";
import { plural } from "../../lib/format";
import { PicturePicker } from "../../components/PicturePicker";
import { storeTaskPicture } from "../../lib/taskPictures";
import { NoteBody, stillTagged, useMentionPicker } from "./mentions";
import { DbError, supabase, unwrap } from "../../lib/supabase";
import { useConfirm } from "../../components/Confirm";

type Subject =
  | { contact_id: string }
  | { athlete_id: string }
  | { factory_id: string }
  | { organization_id: string }
  | { order_id: string }
  | { lead_id: string }
  | { task_id: string }
  | { bug_report_id: string }
  | { project_id: string }
  | { social_post_id: string };

export function useDeleteNote() {
  return useDbAction({
    tables: ["notes"],
    run: async (id: string) =>
      expectRows(unwrap(await supabase.from("notes").delete().eq("id", id).select("id")), "The note wasn't deleted. You may not have permission."),
    success: () => null,
    failure: () => "Couldn't delete the note",
  });
}

// A note's heading line: what it's about (before), when and who, then its button (after).
export function NoteMeta({ note, before, after }: { note: Note; before?: ReactNode; after: ReactNode }) {
  return (
    <div className="note-meta">
      {before}
      <DateTime value={note.created_at} />
      {(note.author_name ?? note.author?.email) && <span className="note-author">{note.author_name ?? note.author?.email}</span>}
      {note.from_factory && <span className="status tone-accent">Factory</span>}
      {note.admins_only && <span className="status tone-muted">Admins only</span>}
      {after}
    </div>
  );
}

// Notes timeline for a contact, organization, athlete, factory, order, lead, task or bug report, newest first, with a
// box to add one. Admins delete any note; anyone else (a factory on its orders and tasks, anyone on their bug reports)
// only their own. A task's notes can carry pictures, pasted, dropped or chosen. adminsOnly offers admins an "Admins only" tick box, for notes the other side never sees (bug reports).
export function NotesSection({
  subject,
  placeholder,
  hint,
  adminsOnly = false,
}: {
  subject: Subject;
  placeholder?: string;
  hint?: string;
  adminsOnly?: boolean;
}) {
  const ask = useConfirm();
  const { role, userId } = useSignedIn();
  const canDelete = (n: Note) => role === "admin" || n.created_by === userId;
  const input = useRef<HTMLTextAreaElement>(null);
  const [column, subjectId] = Object.entries(subject)[0] as [NoteSubject, string];
  const notes = useNotesAbout(column, subjectId);
  const own = notes.data ?? [];
  const [privateNote, setPrivateNote] = useState(false);
  const takesPictures = column === "task_id";
  const [pictures, setPictures] = useState<File[]>([]);
  const offerPrivate = adminsOnly && role === "admin";
  const { notify } = useNotice();
  // Admins, Marketing and Designers tag people with @: the ones who can read this note.
  const canTag = role === "admin" || role === "marketing" || role === "designer";
  const mentionable = useMentionable(column, subjectId, offerPrivate && privateNote, canTag);
  const people = mentionable.data ?? [];
  const picker = useMentionPicker(input, people);

  // Reply on the Dashboard opens this page with ?reply=<note>: the box starts ready, tagging the note's author when
  // they can be tagged here (so they get an email), and scrolled into view.
  const [params] = useSearchParams();
  const replyTo = params.get("reply");
  const replied = useRef<string | null>(null);
  useEffect(() => {
    const el = input.current;
    if (!replyTo || replied.current === replyTo || !el || notes.isPending || (canTag && mentionable.isPending)) return;
    replied.current = replyTo;
    const note = own.find((n) => n.id === replyTo);
    const author = note && note.created_by !== userId ? people.find((p) => p.id === note.created_by) : undefined;
    if (author && !el.value) {
      el.value = `@${author.name} `;
      picker.preset(author);
    }
    el.scrollIntoView({ block: "center" });
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [replyTo, notes.isPending, mentionable.isPending, canTag, own, people, userId, picker]);

  // The database stamps the time and author. Then the people still tagged in it are recorded, and emailed.
  const add = useDbAction({
    tables: ["notes", "note_mentions"],
    run: async ({ body, files }: { body: string; files: File[] }) => {
      let noteId: string;
      if (files.length) {
        // The pictures first, then the note with them in one go, so its email never goes out without them.
        const stored = await Promise.all(files.map((f) => storeTaskPicture(f, subjectId)));
        noteId = unwrap(await supabase.rpc("add_task_note", { p_task: subjectId, p_body: body, p_pictures: stored }));
      } else {
        const { data: note, error } = await supabase
          .from("notes")
          .insert({ ...subject, body, ...(offerPrivate && privateNote ? { admins_only: true } : {}) })
          .select("id")
          .single();
        if (error) throw new DbError(error);
        noteId = note.id;
      }
      const tagged = stillTagged(body, picker.picked);
      if (!tagged.length) return 0;
      return unwrap(await supabase.rpc("mention_in_note", { note_id: noteId, people: tagged }));
    },
    success: () => {
      if (input.current) input.current.value = "";
      setPictures([]);
      picker.reset();
      return null;
    },
    // What was typed, and the pictures, stay in the box, so nothing is lost.
    failure: () => "Couldn't save the note",
  });
  const remove = useDeleteNote();

  // Ready for the next note once the box is enabled again.
  const refocus = () => setTimeout(() => input.current?.focus());

  const box = (
    <div className="mention-box">
      <textarea
        ref={input}
        name="body"
        rows={5}
        aria-label="New note"
        disabled={add.isPending}
        placeholder={placeholder ?? "Add a note: a call, a conversation, something to remember…"}
        onInput={picker.look}
        onClick={picker.look}
        onBlur={picker.close}
        // Enter saves the note; Shift+Enter adds a line break. While the @ list is open, Enter picks a name.
        onKeyDown={(event) => {
          if (picker.onKeyDown(event)) return;
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
      />
      {picker.list}
    </div>
  );

  return (
    <>
      <h2>
        Notes <Count n={own.length} />
      </h2>
      <form
        className="note-form"
        onSubmit={(event) => {
          event.preventDefault();
          const body = input.current?.value.trim() ?? "";
          if (!add.isPending && (body || pictures.length))
            add.mutate({ body, files: pictures }, {
              onSettled: refocus,
              onSuccess: (tagged) => {
                if (tagged) notify("success", `Note saved. ${plural(Number(tagged), "person", "people")} tagged will get an email and see it on their Dashboard.`);
              },
            });
        }}
      >
        {takesPictures ? (
          <PicturePicker files={pictures} onChange={setPictures} picturesOnly compact>
            {box}
          </PicturePicker>
        ) : (
          box
        )}
        {offerPrivate && (
          <label className="check">
            <input type="checkbox" checked={privateNote} onChange={(e) => setPrivateNote(e.target.checked)} disabled={add.isPending} />
            Admins only: not shown to them, and no email
          </label>
        )}
        <p className="muted small">
          {hint && `${hint} `}Press Enter to save. Shift+Enter starts a new line.{people.length > 0 && " Type @ to tag someone."}{takesPictures && " Paste or drop pictures here too."}
        </p>
        {pictures.length > 0 && (
          <button type="submit" className="primary small" disabled={add.isPending}>
            {add.isPending ? "Saving…" : "Save note"}
          </button>
        )}
      </form>
      {own.length ? (
        <ol className="notes-list">
          {own.map((n) => (
            <li key={n.id} className="note">
              <NoteMeta
                note={n}
                after={
                  canDelete(n) && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Delete note"
                    title="Delete note"
                    onClick={async () => (await ask("Delete this note? This can't be undone.")) && remove.mutate(n.id)}
                  >
                    ×
                  </button>
                  )
                }
              />
              <NoteBody note={n} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty">{notes.isPending ? "Loading…" : "No notes yet."}</p>
      )}
    </>
  );
}
