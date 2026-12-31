import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import { BUG_FILE_ACCEPT, BUG_FILE_KINDS, PICTURE_TYPES, isBugDocument, pictureLink } from "../lib/pictures";
import { Optional } from "./ui";

export const MAX_PICTURES = 5;
const PICTURE_KINDS = "pictures (JPEG, PNG, WebP or GIF)";
export const isPicture = (f: File) => PICTURE_TYPES.includes(f.type);
const canAdd = (f: File) => isPicture(f) || isBugDocument(f);
// The files from a file input, or dropped or pasted, split into those that can be added and the names of those that can't.
export const sortOut = (files: FileList | File[] | null, picturesOnly = false) => {
  const takes = picturesOnly ? isPicture : canAdd;
  const all = [...(files ?? [])];
  return { taken: all.filter(takes), refused: all.filter((f) => !takes(f)).map((f) => f.name) };
};
export const refusedMessage = (names: string[], picturesOnly = false) =>
  names.length ? `${names.join(", ")} ${names.length === 1 ? "isn't" : "aren't"} added: only ${picturesOnly ? PICTURE_KINDS : BUG_FILE_KINDS} can be.` : "";

// Choosing screenshots and files for something not saved yet (a bug report, changes to a design): a file input, plus
// pasting and dropping, with a small preview of each picture and the name of each file, to take any back off.
// picturesOnly leaves documents out. compact shows the file input as a link, for a small form such as Notes. What's inside it (children), such as the text box, takes pastes and drops too.
export function PicturePicker({
  files,
  onChange,
  picturesOnly = false,
  compact = false,
  children,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  picturesOnly?: boolean;
  compact?: boolean;
  children?: ReactNode;
}) {
  const what = picturesOnly ? "Screenshots" : "Screenshots and files";
  // A preview of each picture, let go once the files change.
  const previews = useMemo(() => files.map((f) => (isPicture(f) ? URL.createObjectURL(f) : "")), [files]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);
  const [refused, setRefused] = useState("");
  const add = (chosen: FileList | File[] | null) => {
    const { taken, refused: names } = sortOut(chosen, picturesOnly);
    const tooMany = files.length + taken.length > MAX_PICTURES ? `Only ${MAX_PICTURES} can be added: the rest were left out.` : "";
    setRefused([refusedMessage(names, picturesOnly), tooMany].filter(Boolean).join(" "));
    if (taken.length) onChange([...files, ...taken].slice(0, MAX_PICTURES));
  };

  return (
    <div
      className="picture-picker"
      onPaste={(e) => {
        // Copying from Word or Excel puts a picture of the text beside the text itself: then the text is what's wanted.
        if (e.clipboardData.files.length && !e.clipboardData.getData("text/plain")) {
          e.preventDefault();
          add(e.clipboardData.files);
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(e.dataTransfer.files);
      }}
    >
      {children}
      {files.length < MAX_PICTURES && (
        <label className={compact ? "link-button small picture-add-link" : "picture-add"}>
          {compact ? "Add pictures" : <Optional>{what}</Optional>}
          <input
            type="file"
            className={compact ? "sr-only" : undefined}
            accept={picturesOnly ? PICTURE_TYPES.join(",") : BUG_FILE_ACCEPT}
            multiple
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
          {!compact && (
            <span className="muted small">
              Up to {MAX_PICTURES} {picturesOnly ? PICTURE_KINDS : BUG_FILE_KINDS}, 10 MB each. You can also paste or drop them here.
            </span>
          )}
        </label>
      )}
      {refused && (
        <p className="notice error" role="alert">
          {refused}
        </p>
      )}
      {files.length > 0 && (
        <ul className="picture-thumbs" aria-label={`Chosen ${what.toLowerCase()}`}>
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              {previews[i] ? <img src={previews[i]} alt={f.name} /> : <span className="file-chip">{f.name}</span>}
              <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// A stored picture, small: it opens full size in a new tab.
export function Thumb({ id, name }: { id: string; name: string }) {
  const [link, setLink] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void pictureLink(id).then((l) => live && setLink(l));
    return () => {
      live = false;
    };
  }, [id]);
  if (link === undefined) return <span className="picture-loading" aria-label={`Loading ${name}`} />;
  if (!link) return <span className="muted small">{name} can&apos;t be shown.</span>;
  return (
    <a href={link} target="_blank" rel="noreferrer" title="Open full size">
      <img src={link} alt={name} />
    </a>
  );
}
