import { useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Thumb } from "../../components/PicturePicker";
import type { Note } from "../../data/queries";

// @ mentions in Notes boxes. Typing @ offers the people who can be tagged on that note; picking one writes
// "@Their Name" in the note and remembers who that is. Once the note is saved, NotesSection records the people
// whose "@Name" is still in it (mention_in_note), and each gets an email and a line in Mentions on their Dashboard.

export type Person = { id: string; name: string; role: string };

// The "@query" just before the cursor, if the person is typing a tag: "@" at the start or after a space, then up to
// 30 letters (names have spaces, so a space doesn't end it).
export function tagBeforeCursor(text: string, cursor: number) {
  const before = text.slice(0, cursor);
  const match = /(^|\s)@([^@\n]{0,30})$/.exec(before);
  return match ? { start: cursor - match[2].length - 1, query: match[2] } : null;
}

// The people whose name matches what's typed after @: any word of the name starting with it, or the whole name.
export function matching(people: Person[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return people.slice(0, 8);
  return people
    .filter((p) => {
      const name = p.name.toLowerCase();
      return name.startsWith(q) || name.split(/\s+/).some((word) => word.startsWith(q));
    })
    .slice(0, 8);
}

// The ids of the people picked whose "@Name" is still in the note when it's saved.
export function stillTagged(body: string, picked: Map<string, string>) {
  return [...new Set([...picked].filter(([name]) => body.includes(`@${name}`)).map(([, id]) => id))];
}

// What the Notes box needs to offer and fill in tags.
export function useMentionPicker(box: RefObject<HTMLTextAreaElement | null>, people: Person[]) {
  const [tag, setTag] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  // Name shown -> person, for everyone picked since the box was last cleared.
  const [picked, setPicked] = useState(() => new Map<string, string>());
  const options = tag ? matching(people, tag.query) : [];
  const open = options.length > 0;

  const look = () => {
    const el = box.current;
    if (!el || !people.length) return setTag(null);
    const found = tagBeforeCursor(el.value, el.selectionStart ?? el.value.length);
    setTag(found);
    setActive(0);
  };

  const choose = (person: Person) => {
    const el = box.current;
    if (!el || !tag) return;
    const cursor = el.selectionStart ?? el.value.length;
    // Replaces "@query" with "@Their Name ", leaving the cursor after it.
    el.setRangeText(`@${person.name} `, tag.start, cursor, "end");
    el.focus();
    setPicked((m) => new Map(m).set(person.name, person.id));
    setTag(null);
  };

  // Up and Down move through the list, Enter or Tab picks, Escape closes it. Returns true when it used the key.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!open) return false;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (i + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      choose(options[active]);
      return true;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setTag(null);
      return true;
    }
    return false;
  };

  const list = open ? (
    <ul className="mention-list" role="listbox" aria-label="People to tag">
      {options.map((p, i) => (
        <li key={p.id} role="option" aria-selected={i === active}>
          <button
            type="button"
            className={i === active ? "active" : undefined}
            // Picked on mouse down, before the box loses focus.
            onMouseDown={(e) => {
              e.preventDefault();
              choose(p);
            }}
          >
            {p.name} <span className="muted small">{p.role === "admin" ? "Admin" : p.role === "marketing" ? "Marketing" : "Designer"}</span>
          </button>
        </li>
      ))}
    </ul>
  ) : null;

  // Counts someone as picked without the list, for a box that starts with their name (Reply on the Dashboard).
  const preset = (person: Person) => setPicked((m) => new Map(m).set(person.name, person.id));

  return { look, onKeyDown, list, picked, preset, reset: () => setPicked(new Map()), close: () => setTag(null) };
}

// A note's text, with the people it tags highlighted.
export function NoteBody({ note }: { note: Pick<Note, "body" | "mentions" | "pictures"> }) {
  const pictures = [...(note.pictures ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return (
    <>
      <NoteWords note={note} />
      {pictures.length > 0 && (
        <ul className="picture-thumbs" aria-label="Pictures in this note">
          {pictures.map((p) => (
            <li key={p.id}>
              <Thumb id={p.id} name={p.name} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function NoteWords({ note }: { note: Pick<Note, "body" | "mentions"> }) {
  const names = [...new Set((note.mentions ?? []).map((m) => m.mentioned_name))].sort((a, b) => b.length - a.length);
  if (!names.length) return <p className="note-body">{note.body}</p>;
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(@(?:${names.map(escape).join("|")}))`, "g");
  const parts: ReactNode[] = note.body.split(pattern).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="mention">
        {part}
      </mark>
    ) : (
      part
    ),
  );
  return <p className="note-body">{parts}</p>;
}
