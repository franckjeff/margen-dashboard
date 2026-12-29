import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type DragEvent, createContext, useContext, useState } from "react";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { invalidate, useDbAction } from "../../data/mutations";
import { type Task, keys, useDesignReviews } from "../../data/queries";
import { formatDate, plural } from "../../lib/format";
import { messageOf } from "../../lib/supabase";
import { fileSize } from "../orders/OrderFiles";
import { inParallel } from "../orders/orderFileUpload";
import { type DesignFile, type Folder, type FolderRef, type Overview, type SubFolder, type Version, addDesignFile, callDesigns, openDesignFile, showPath } from "./designApi";
import { ReviewPanel, SendForReview, useDesignOverview } from "./DesignReview";
import { FilePreview } from "./FilePreview";
import { FolderIcon, type FolderChoice, FolderPick, folderProblem, Trail, chooseFolder } from "./FolderPick";

// A design task's files in OneDrive: its folder, a folder for each version of the design (V1, V2…), and the review.
// Files dropped on the section go to the latest version; dropped on an open folder, to that folder.

type Upload = { key: string; file: File; folder: FolderRef; sent: number; state: "waiting" | "sending" | "failed"; error?: string; stop: AbortController };

const STATES: Record<string, { text: string; tone: string }> = {
  in_review: { text: "In review", tone: "warn" },
  changes_requested: { text: "Changes requested", tone: "warn" },
  approved: { text: "Approved", tone: "success" },
};

// What the open folders need from the section around them.
type Section = { task: Task; latest: Version | undefined; versions: Version[]; add: (files: File[], folder: FolderRef, version: FolderRef | null) => void };
const SectionContext = createContext<Section | null>(null);

// Dragging files over an element: whether they're over it, and what it does with them.
function useDrop(enabled: boolean, onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        // Always caught, so a file dropped where it can't go doesn't open in place of the app.
        e.preventDefault();
        e.stopPropagation();
        if (enabled) setOver(true);
        else e.dataTransfer.dropEffect = "none";
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        const files = [...e.dataTransfer.files];
        if (enabled && files.length) onFiles(files);
      },
    },
  };
}

export function DesignFiles({ task }: { task: Task }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const ask = useConfirm();
  const overview = useDesignOverview(task);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [choosing, setChoosing] = useState(false);
  // The folder being looked at, when it isn't the task's own.
  const [at, setAt] = useState<FolderRef | null>(null);
  const data = overview.data;
  const versions = data?.versions ?? [];
  const latest = versions[0];
  const inReview = task.design?.state === "in_review";
  const canAdd = Boolean(data && !data.needs_folder && data.access.can_add);
  const sending = uploads.some((u) => u.state !== "failed");
  const change = (key: string, patch: Partial<Upload>) => setUploads((all) => all.map((u) => (u.key === key ? { ...u, ...patch } : u)));
  const refresh = () => invalidate(queryClient, "design_files");

  const send = async (batch: Upload[]) => {
    // Closing the tab stops files on their way, so the browser asks first, even from another page of the app.
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    const renamed: string[] = [];
    let added = 0;
    let failed = 0;
    try {
      await inParallel(
        batch.map((u) => async () => {
          if (u.stop.signal.aborted) return;
          change(u.key, { state: "sending", error: undefined, sent: 0 });
          try {
            const name = await addDesignFile(task.id, u.folder.id, u.file, (sent) => change(u.key, { sent }), u.stop.signal);
            if (name !== u.file.name) renamed.push(`${u.file.name} was already there, so yours is ${name}`);
            added += 1;
            setUploads((all) => all.filter((x) => x.key !== u.key));
          } catch (e) {
            if (u.stop.signal.aborted) return;
            failed += 1;
            change(u.key, { state: "failed", error: messageOf(e) });
          }
        }),
      );
    } finally {
      window.removeEventListener("beforeunload", warn);
    }
    await refresh();
    const where = batch[0].folder.name;
    if (failed) notify("error", `${added ? `Added ${plural(added, "file")} to ${where}; ` : ""}${plural(failed, "file")} couldn't be added. Use Try again.`);
    else if (added) notify("success", `Added ${added === 1 ? "1 file" : plural(added, "file")} to ${where}.${renamed.length ? ` ${renamed.join(". ")}.` : ""}`);
  };
  const start = (files: File[], folder: FolderRef) => {
    const full = files.filter((f) => f.size > 0);
    if (full.length < files.length) notify("error", "Empty files and folders can't be dropped here. Add the files inside them.");
    const batch: Upload[] = full.map((file, n) => ({ key: `${Date.now()}-${n}-${file.name}`, file, folder, sent: 0, state: "waiting", stop: new AbortController() }));
    if (!batch.length) return;
    setUploads((all) => [...all, ...batch]);
    void send(batch);
  };
  // To a chosen folder. An older version isn't where new work usually goes, so that's asked first.
  const add = async (files: File[], folder: FolderRef, version: FolderRef | null) => {
    if (version && latest && version.id !== latest.id && !(await ask(`Add to ${version.name}?\n\n${latest.name} is the latest version.`))) return;
    start(files, folder);
  };

  const newVersion = useDbAction({
    tables: ["design_files"],
    run: () => callDesigns<FolderRef>({ action: "new_version", task_id: task.id }),
    success: () => undefined,
    failure: () => "Couldn't start a new version",
  });
  const startVersion = (then?: (version: FolderRef) => void) =>
    newVersion.mutate(undefined, {
      onSuccess: (made) => {
        setAt(null);
        if (then) then(made as FolderRef);
        else notify("success", `${(made as FolderRef).name} is ready: drop your design in it.`);
      },
    });
  // To the latest version, starting V1 when there's none, or the next when the latest has been reviewed.
  const addToLatest = async (files: File[]) => {
    if (!latest) return startVersion((v) => start(files, v));
    if (!latest.status) return start(files, latest);
    if (await ask(`Start a new version?\n\n${latest.name} has been reviewed, so it's closed. Your ${files.length === 1 ? "file goes" : "files go"} in the next one.`))
      startVersion((v) => start(files, v));
  };
  const target = !latest ? "V1" : latest.status ? "a new version" : latest.name;
  const drop = useDrop(canAdd && !inReview && !newVersion.isPending, (files) => void addToLatest(files));
  const trail = data?.trail ?? [];
  const here = at ?? trail.at(-1);

  return (
    <section className={`card section design-files${drop.over ? " drop-over" : ""}`} {...drop.handlers}>
      <div className="section-head">
        <h2>Design files</h2>
        <div className="design-actions">
          {data?.web_url && (
            <a className="button small" href={data.web_url} target="_blank" rel="noreferrer" title="Only opens if this folder is shared with you in OneDrive">
              Open in OneDrive
            </a>
          )}
          {data?.access.can_choose && !data.needs_folder && (
            <button type="button" className="small" onClick={() => setChoosing(true)}>
              Change folder
            </button>
          )}
        </div>
      </div>
      <ReviewPanel task={task} overview={data} />
      {overview.isPending ? (
        <div className="design-loading" role="status">
          Opening the design&apos;s folder in OneDrive…
        </div>
      ) : overview.isError ? (
        <p className="error-text">
          Couldn&apos;t reach the design&apos;s folder: {overview.error.message}{" "}
          <button type="button" className="link-button" onClick={() => void overview.refetch()}>
            Try again
          </button>
        </p>
      ) : data!.needs_folder ? (
        <NeedsFolder overview={data!} onChoose={() => setChoosing(true)} />
      ) : (
        <SectionContext.Provider value={{ task, latest, versions, add: (files, folder, version) => void add(files, folder, version) }}>
          {/* The folders above it, as links, say this already when it's inside the approved one. */}
          {trail.length < 2 && <p className="muted small">{showPath(data!.access.path)}</p>}
          {canAdd && !inReview && (
            <div className="design-add">
              <label className={`button${newVersion.isPending ? " disabled" : ""}`}>
                Add files to {target}
                <input
                  type="file"
                  multiple
                  hidden
                  disabled={newVersion.isPending}
                  onChange={(e) => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = "";
                    if (files.length) void addToLatest(files);
                  }}
                />
              </label>
              <button type="button" disabled={newVersion.isPending} onClick={() => startVersion()}>
                {newVersion.isPending ? "Starting…" : "New version"}
              </button>
              <span className={`drop-hint small${drop.over ? "" : " muted"}`}>{drop.over ? `Drop to add to ${target}` : `Or drop your design here to add it to ${target}.`}</span>
            </div>
          )}
          <SendForReview task={task} overview={data!} uploading={sending} />
          {uploads.length > 0 && (
            <Uploads
              uploads={uploads}
              onCancel={(u) => {
                u.stop.abort();
                setUploads((all) => all.filter((x) => x.key !== u.key));
              }}
              onRetry={(u) => void send([u])}
            />
          )}
          {trail.length > 1 && <Trail trail={at ? trail.slice(0, trail.findIndex((f) => f.id === at.id) + 1) : trail} onOpen={(id) => setAt(trail.find((f) => f.id === id) ?? null)} />}
          {at && (
            <button type="button" className="link-button small" onClick={() => setAt(null)}>
              Back to this task&apos;s folder
            </button>
          )}
          {here && <FolderView key={here.id} folder={here} version={null} home={!at} />}
        </SectionContext.Provider>
      )}
      {choosing && <ChooseFolderDialog task={task} onClose={() => setChoosing(false)} />}
    </section>
  );
}

function NeedsFolder({ overview, onChoose }: { overview: Overview; onChoose: () => void }) {
  const { access, problem } = overview;
  return (
    <div className="needs-folder">
      <p>
        <strong>Needs a folder.</strong>{" "}
        {problem ?? (access.designer_id ? "Choose where this design's versions go in OneDrive." : "Give the task to a Designer first, then choose their folder for it.")}
      </p>
      {access.can_choose ? (
        <button type="button" className="primary" onClick={onChoose}>
          Choose a folder
        </button>
      ) : (
        access.designer_id && <p className="muted small">The person who gave you this task, or an admin, can choose it.</p>
      )}
    </div>
  );
}

function ChooseFolderDialog({ task, onClose }: { task: Task; onClose: () => void }) {
  const [choice, setChoice] = useState<FolderChoice | null>(null);
  const design = task.design;
  const save = useDbAction({
    tables: ["task_designs"],
    run: () => chooseFolder(task.id, choice!),
    success: () => "The design's folder is set.",
    failure: () => "Couldn't set the folder",
  });
  return (
    <Dialog title="Choose the design's folder" onClose={onClose}>
      <div className="stack">
        {design?.folder_id && <p className="muted small">The files already in {showPath(design.path)} stay where they are.</p>}
        {design?.designer_id && <FolderPick designer={{ id: design.designer_id, name: design.designer_name ?? "The Designer" }} title={task.title} onChange={setChoice} />}
        <div className="form-actions">
          <button type="button" className="primary" disabled={!choice || Boolean(folderProblem(choice)) || save.isPending} onClick={() => save.mutate(undefined, { onSuccess: onClose })}>
            {save.isPending ? "Saving…" : "Use this folder"}
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </Dialog>
  );
}

// What's in one folder: its folders, each opened in place, then its files. home: the task's own folder, whose versions
// come first, newest on top, with the latest open.
function FolderView({ folder, version, home = false }: { folder: FolderRef; version: Version | null; home?: boolean }) {
  const { task, versions, latest, add } = useContext(SectionContext)!;
  const { notify } = useNotice();
  const ask = useConfirm();
  const inside = useQuery({ queryKey: keys.designFolder(task.id, folder.id), queryFn: () => callDesigns<Folder>({ action: "folder", task_id: task.id, folder_id: folder.id }) });
  const [naming, setNaming] = useState(false);
  const canAdd = Boolean(inside.data?.can_add);
  const drop = useDrop(canAdd, (files) => add(files, folder, version));
  const remove = useDbAction({
    tables: ["design_files"],
    run: (f: DesignFile) => callDesigns({ action: "delete", task_id: task.id, item_id: f.id }),
    success: (f) => `Deleted ${f.name}. It can be restored from OneDrive's recycle bin.`,
    failure: (f) => `Couldn't delete ${f.name}`,
  });

  if (inside.isPending)
    return (
      <p className="muted small" role="status">
        Loading {folder.name}…
      </p>
    );
  if (inside.isError)
    return (
      <p className="error-text">
        Couldn&apos;t open {folder.name}: {inside.error.message}{" "}
        <button type="button" className="link-button" onClick={() => void inside.refetch()}>
          Try again
        </button>
      </p>
    );
  const { folders, files } = inside.data;
  const rank = (f: FolderRef) => (home ? versions.findIndex((v) => v.id === f.id) : -1);
  const ordered = [...folders.filter((f) => rank(f) >= 0).sort((a, b) => rank(a) - rank(b)), ...folders.filter((f) => rank(f) < 0)];
  return (
    // In the task's own folder, a drop is the section's: it goes to the latest version.
    <div className={`folder-view${drop.over && !home ? " drop-over" : ""}`} {...(home ? {} : drop.handlers)}>
      {drop.over && !home && <p className="drop-hint small">Drop to add to {folder.name}</p>}
      {ordered.map((f) => {
        const v = home ? versions.find((x) => x.id === f.id) : undefined;
        return <FolderNode key={f.id} folder={f} version={v ?? version} own={Boolean(v)} open={Boolean(v && v.id === latest?.id)} />;
      })}
      {files.length > 0 && (
        <ul className="file-list">
          {files.map((f) => (
            <li key={f.id}>
              <FilePreview className="file-thumb" name={f.name} src={f.preview} />
              <span className="file-name">
                {f.name}
                <span className="muted small block">{[fileSize(f.size), f.modified_at && formatDate(f.modified_at), f.added_by].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="file-actions">
                <button type="button" className="small" onClick={() => void openDesignFile(task.id, f.id).catch((e) => notify("error", `Couldn't download ${f.name}: ${messageOf(e)}`))}>
                  Download
                </button>
                {f.can_delete && (
                  <button
                    type="button"
                    className="small danger"
                    disabled={remove.isPending}
                    onClick={async () => (await ask(`Delete ${f.name}?\n\nIt goes to the OneDrive recycle bin, where it can be restored.`)) && remove.mutate(f)}
                  >
                    Delete
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!folders.length && !files.length && <p className="muted small">{home ? "No versions yet." : "Nothing in this folder yet."}</p>}
      {canAdd && (
        <div className="folder-tools">
          {!home && (
            <label className="button small">
              Add files
              <input
                type="file"
                multiple
                hidden
                aria-label={`Add files to ${folder.name}`}
                onChange={(e) => {
                  const chosen = [...(e.target.files ?? [])];
                  e.target.value = "";
                  if (chosen.length) add(chosen, folder, version);
                }}
              />
            </label>
          )}
          <button type="button" className="small" aria-label={`New folder in ${folder.name}`} onClick={() => setNaming(true)}>
            New folder
          </button>
        </div>
      )}
      {naming && <NewFolder folder={folder} onClose={() => setNaming(false)} />}
    </div>
  );
}

function FolderNode({ folder, version, own, open: startsOpen }: { folder: SubFolder; version: Version | null; own: boolean; open: boolean }) {
  const { task, latest } = useContext(SectionContext)!;
  const ask = useConfirm();
  const reviews = useDesignReviews(task.id);
  // Opened or closed by hand; until then, the latest version is the open one.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? startsOpen;
  const review = own ? reviews.data?.find((r) => r.version_folder_id === folder.id && r.status !== "withdrawn") : undefined;
  const state = own && version?.status ? STATES[version.status] : undefined;
  const remove = useDbAction({
    tables: ["design_files"],
    run: () => callDesigns({ action: "delete_folder", task_id: task.id, folder_id: folder.id }),
    success: () => `Deleted ${folder.name}. It can be restored from OneDrive's recycle bin.`,
    failure: () => `Couldn't delete ${folder.name}`,
  });
  const holds = folder.items === 0 ? "It's empty." : `Everything in it (${plural(folder.items, "item")}) is deleted too.`;
  return (
    <div className={own ? "folder-node version" : "folder-node"}>
      <div className="folder-line">
        <button type="button" className="folder-toggle" aria-expanded={open} onClick={() => setToggled(!open)}>
          <span className="folder-caret" aria-hidden="true">
            {open ? "▾" : "▸"}
          </span>
          <FolderIcon /> <span className="file-name">{folder.name}</span>
          {own && latest?.id === folder.id && <span className="status tone-accent">Latest</span>}
          {state && <span className={`status tone-${state.tone}`}>{state.text}</span>}
          <span className="muted small">
            {review ? `${review.decided_by_name ?? review.reviewer_name ?? ""}, ${formatDate(review.decided_at ?? review.sent_at)}` : folder.items === 0 ? "Empty" : plural(folder.items, "item")}
          </span>
        </button>
        {folder.can_delete && (
          <button
            type="button"
            className="small danger"
            aria-label={`Delete folder ${folder.name}`}
            disabled={remove.isPending}
            onClick={async () => (await ask(`Delete ${folder.name}?\n\n${holds} It goes to the OneDrive recycle bin, where MARGEN can restore it.`)) && remove.mutate()}
          >
            {remove.isPending ? "Deleting…" : "Delete"}
          </button>
        )}
      </div>
      {open && <FolderView folder={folder} version={version} />}
    </div>
  );
}

function NewFolder({ folder, onClose }: { folder: FolderRef; onClose: () => void }) {
  const { task } = useContext(SectionContext)!;
  const [name, setName] = useState("");
  const make = useDbAction({
    tables: ["design_files"],
    run: () => callDesigns({ action: "new_folder", task_id: task.id, folder_id: folder.id, name }),
    success: () => `Added ${name.trim()} to ${folder.name}.`,
    failure: () => "Couldn't make the folder",
  });
  return (
    <Dialog title={`New folder in ${folder.name}`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          make.mutate(undefined, { onSuccess: onClose });
        }}
      >
        <label>
          Name
          <input required autoFocus maxLength={120} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={make.isPending || !name.trim()}>
            {make.isPending ? "Making…" : "Make folder"}
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// The files on their way, each with its progress, and those that failed.
function Uploads({ uploads, onCancel, onRetry }: { uploads: Upload[]; onCancel: (u: Upload) => void; onRetry: (u: Upload) => void }) {
  return (
    <div className="upload-list" aria-live="polite">
      {uploads.some((u) => u.state !== "failed") && <p className="muted small">Keep the Dashboard open until they&apos;re added.</p>}
      <ul>
        {uploads.map((u) => (
          <li key={u.key} className={`upload ${u.state}`}>
            <div className="upload-line">
              <span className="file-name">
                {u.file.name} <span className="muted">to {u.folder.name}</span>
              </span>
              <span className="muted small">
                {u.state === "failed" ? u.error : u.state === "waiting" ? "Waiting…" : `${fileSize(u.sent)} of ${fileSize(u.file.size)} · ${Math.floor((u.sent / u.file.size) * 100)}%`}
              </span>
              <span className="file-actions">
                {u.state === "failed" && (
                  <button type="button" className="small" onClick={() => onRetry(u)}>
                    Try again
                  </button>
                )}
                <button type="button" className="small" aria-label={`${u.state === "failed" ? "Dismiss" : "Cancel"} ${u.file.name}`} onClick={() => onCancel(u)}>
                  {u.state === "failed" ? "Dismiss" : "Cancel"}
                </button>
              </span>
            </div>
            <progress value={u.sent} max={u.file.size} aria-label={`${u.file.name} upload`} />
          </li>
        ))}
      </ul>
    </div>
  );
}
