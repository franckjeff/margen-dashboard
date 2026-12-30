import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNotice } from "../../components/Notice";
import { MAX_PICTURES, Thumb, isPicture, refusedMessage, sortOut } from "../../components/PicturePicker";
import { BUG_FILE_ACCEPT, BUG_FILE_KINDS, PICTURE_TYPES, pictureLink, uploadFile } from "../../lib/pictures";
import { messageOf, supabase, unwrap } from "../../lib/supabase";

// Screenshots and files on a bug report (see the bug_report_pictures and bug_report_files migrations): added when
// reporting it or afterwards, by its reporter or an admin, kept privately like the pictures in calls and tasks, and
// seen by whoever can see the report. Pictures show; documents (PDF, Excel, CSV, Word, text) are downloaded.

const bugPicturesKey = (bugId: string) => ["bugPictures", bugId] as const;

export function useBugPictures(bugId: string) {
  return useQuery({
    queryKey: bugPicturesKey(bugId),
    queryFn: async () =>
      unwrap(await supabase.from("files").select("id, name, content_type, size_bytes").eq("bug_report_id", bugId).order("created_at")) as {
        id: string;
        name: string;
        content_type: string;
        size_bytes: number;
      }[],
  });
}

// Stores pictures and files on a bug report. Gives back how many couldn't be stored.
export async function storeBugPictures(bugId: string, files: File[]) {
  let failed = 0;
  for (const file of files) {
    try {
      await uploadFile(file, { bug_report_id: bugId });
    } catch {
      failed++;
    }
  }
  return failed;
}

const sizeOf = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// A document's download link, under its own name.
export function DocumentLink({ id, name, size }: { id: string; name: string; size: number }) {
  const [link, setLink] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void pictureLink(id).then((l) => live && setLink(l));
    return () => {
      live = false;
    };
  }, [id]);
  const label = (
    <>
      {name} <span className="muted small">{sizeOf(size)}</span>
    </>
  );
  if (link === undefined) return <span className="file-chip">{label}</span>;
  if (!link) return <span className="muted small">{name} can&apos;t be downloaded.</span>;
  return (
    <a className="file-chip" href={link} download={name} title={`Download ${name}`}>
      {label}
    </a>
  );
}

// A report's screenshots and files, with Add files for its reporter and admins.
export function BugPictures({ bugId, canAdd }: { bugId: string; canAdd: boolean }) {
  const pictures = useBugPictures(bugId);
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);
  const shown = pictures.data ?? [];
  if (!shown.length && !canAdd) return null;

  const pictureRows = shown.filter((f) => PICTURE_TYPES.includes(f.content_type));
  const documentRows = shown.filter((f) => !PICTURE_TYPES.includes(f.content_type));

  const add = async (chosen: FileList | null) => {
    const { taken, refused } = sortOut(chosen);
    if (refused.length) notify("error", refusedMessage(refused));
    if (!taken.length) return;
    const files = taken.slice(0, MAX_PICTURES);
    const what = files.length === 1 ? (isPicture(files[0]) ? "The picture" : "The file") : "The files";
    setBusy(true);
    try {
      const failed = await storeBugPictures(bugId, files);
      if (failed) notify("error", `${failed === files.length ? what : `${failed} of the files`} couldn't be added. Try again.`);
      else notify("success", `${what} ${files.length === 1 ? "is" : "are"} added.`);
    } catch (error) {
      notify("error", `Couldn't add the files: ${messageOf(error)}`);
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: bugPicturesKey(bugId) });
    }
  };

  return (
    <section className="card section">
      <div className="section-head">
        <h2>Screenshots and files</h2>
        {canAdd && (
          <label className="button small" title={`Add ${BUG_FILE_KINDS}, 10 MB each`}>
            {busy ? "Adding…" : "Add files"}
            <input
              type="file"
              className="sr-only"
              accept={BUG_FILE_ACCEPT}
              multiple
              disabled={busy}
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      {pictureRows.length > 0 && (
        <ul className="picture-thumbs">
          {pictureRows.map((p) => (
            <li key={p.id}>
              <Thumb id={p.id} name={p.name} />
            </li>
          ))}
        </ul>
      )}
      {documentRows.length > 0 && (
        <ul className="file-list" aria-label="Files">
          {documentRows.map((f) => (
            <li key={f.id}>
              <DocumentLink id={f.id} name={f.name} size={f.size_bytes} />
            </li>
          ))}
        </ul>
      )}
      {!shown.length && <p className="empty">No screenshots or files yet.</p>}
    </section>
  );
}
