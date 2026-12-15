import { useEffect } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { useUiState } from "../../lib/uiState";
import type { NotesFor } from "../../lib/roles";
import { audienceOf } from "../guide/guideText";
import { notesFor, releasesFor } from "./releases";
import { markVersionSeen } from "./seenVersion";

// What's new: each version's changes, newest first, for the signed-in user's kind of account. Like the User guide,
// admins read their own notes, or choose those factory, club, Marketing, Athlete or Designer users see.
const AUDIENCE_LABELS: Record<NotesFor, string> = {
  admin: "Admin users",
  factory: "Factory users",
  club: "Club users",
  marketing: "Marketing users",
  athlete: "Athlete users",
  designer: "Designer users",
};

const longDate = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function WhatsNewPage() {
  const { role } = useSignedIn();
  const [stored, setChosen] = useUiState<NotesFor>("whatsNewAudience", "admin");
  const chosen: NotesFor = stored in AUDIENCE_LABELS ? stored : "admin";
  // Dealer accounts have no notes yet (and no What's new in their menu).
  const audience: NotesFor | null = role === "admin" ? chosen : audienceOf(role);

  // Opening the page reads the newest notes, so the menu stops marking it.
  useEffect(markVersionSeen, []);

  if (!audience) {
    return (
      <div className="whats-new">
        <h1>What's new</h1>
        <p className="empty">There are no release notes for your account yet.</p>
      </div>
    );
  }
  const releases = releasesFor(audience);

  return (
    <div className="whats-new titles-outside">
      <div className="page-head">
        <div className="title-block">
          <h1>What's new</h1>
          <p className="muted">What changed in each version of the Dashboard, newest first.</p>
        </div>
        {role === "admin" && (
          <label className="inline-select">
            Notes for
            <select value={chosen} onChange={(e) => setChosen(e.target.value as NotesFor)}>
              {(Object.keys(AUDIENCE_LABELS) as NotesFor[]).map((a) => (
                <option key={a} value={a}>
                  {AUDIENCE_LABELS[a]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {role === "admin" && audience !== "admin" && (
        <p className="notice">You're reading the notes {AUDIENCE_LABELS[audience].toLowerCase()} see.</p>
      )}
      {releases.length === 0 && <p className="empty">No release notes for you yet. They&apos;ll show here with the next version.</p>}
      {releases.map((release) => (
        <section key={release.version} className="card section release" aria-labelledby={`release-${release.version}`}>
          <h2 id={`release-${release.version}`}>
            Version {release.version} <span className="muted release-date">{longDate(release.date)}</span>
          </h2>
          <p>{release.summary}</p>
          <ul className="release-notes">
            {notesFor(release, audience).map((note) => (
              <li key={note.title}>
                <strong>{note.title}.</strong> {note.text}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
