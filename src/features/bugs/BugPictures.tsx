import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotice } from "../../components/Notice";
import { Optional } from "../../components/ui";
import { PICTURE_TYPES, pictureLink, uploadPicture } from "../../lib/pictures";
import { messageOf, supabase, unwrap } from "../../lib/supabase";

// Screenshots on a bug report (see the bug_report_pictures migration): added when reporting it or afterwards, by its
// reporter or an admin, kept privately like the pictures in calls and tasks, and seen by whoever can see the report.

export const MAX_PICTURES = 5;
const bugPicturesKey = (bugId: string) => ["bugPictures", bugId] as const;

export function useBugPictures(bugId: string) {
  return useQuery({
    queryKey: bugPicturesKey(bugId),
    queryFn: async () =>
      unwrap(await supabase.from("files").select("id, name").eq("bug_report_id", bugId).order("created_at")) as { id: string; name: string }[],
  });
}

// Stores pictures on a bug report. Gives back how many couldn't be stored.
export async function storeBugPictures(bugId: string, files: File[]) {
  let failed = 0;
  for (const file of files) {
    try {
      await uploadPicture(file, { bug_report_id: bugId });
    } catch {
      failed++;
    }
  }
  return failed;
}

// The pictures from a file input, or dropped or pasted, that are pictures at all.
const picturesIn = (files: FileList | File[] | null) => [...(files ?? [])].filter((f) => PICTURE_TYPES.includes(f.type));

// Choosing screenshots for a new report: a file input, plus pasting, with small previews to take any back off.
export function PicturePicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  // A preview of each picture, let go once the pictures change.
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const add = (more: File[]) => onChange([...files, ...more].slice(0, MAX_PICTURES));

  return (
    <div
      className="picture-picker"
      onPaste={(e) => {
        const pasted = picturesIn(e.clipboardData.files);
        if (pasted.length) {
          e.preventDefault();
          add(pasted);
        }
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(picturesIn(e.dataTransfer.files));
      }}
    >
      {files.length < MAX_PICTURES && (
        <label className="picture-add">
          <Optional>Screenshots</Optional>
          <input
            type="file"
            accept={PICTURE_TYPES.join(",")}
            multiple
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              add(picturesIn(e.target.files));
              e.target.value = "";
            }}
          />
          <span className="muted small">Choose up to {MAX_PICTURES} pictures, or paste or drop them here.</span>
        </label>
      )}
      {files.length > 0 && (
        <ul className="picture-thumbs" aria-label="Chosen screenshots">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              {previews[i] && <img src={previews[i]} alt={f.name} />}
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

function Thumb({ id, name }: { id: string; name: string }) {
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

// A report's screenshots, with Add pictures for its reporter and admins.
export function BugPictures({ bugId, canAdd }: { bugId: string; canAdd: boolean }) {
  const pictures = useBugPictures(bugId);
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);
  const shown = pictures.data ?? [];
  if (!shown.length && !canAdd) return null;

  const add = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try {
      const failed = await storeBugPictures(bugId, files.slice(0, MAX_PICTURES));
      if (failed) notify("error", `${failed === files.length ? "The pictures" : `${failed} of the pictures`} couldn't be added. Try again.`);
      else notify("success", files.length === 1 ? "Picture added." : "Pictures added.");
    } catch (error) {
      notify("error", `Couldn't add the pictures: ${messageOf(error)}`);
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: bugPicturesKey(bugId) });
    }
  };

  return (
    <section className="card section">
      <div className="section-head">
        <h2>Screenshots</h2>
        {canAdd && (
          <label className="button small">
            {busy ? "Adding…" : "Add pictures"}
            <input
              type="file"
              className="sr-only"
              accept={PICTURE_TYPES.join(",")}
              multiple
              disabled={busy}
              onChange={(e) => {
                void add(picturesIn(e.target.files));
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      {shown.length ? (
        <ul className="picture-thumbs">
          {shown.map((p) => (
            <li key={p.id}>
              <Thumb id={p.id} name={p.name} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">No screenshots yet.</p>
      )}
    </section>
  );
}
