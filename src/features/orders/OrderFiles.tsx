import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import type { Order } from "../../data/queries";
import { formatDate, plural } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";
import { type ApprovalStep, type Approvals, ApproveFiles, approvalStepOf, documentLabel, isApproved, useOrderApprovals } from "./OrderApprovals";
import { type PartKey, addOrderFile, call, downloadOrderFile, filesKey } from "./orderFileUpload";

// The order's files in the business OneDrive (see the onedrive edge function): artwork, MARGEN's own files and the
// factory's (its job sheet or PI, its artwork and others), each to the people the function allows. Files added straight in OneDrive show up here too.

export type OrderFile = {
  id: string;
  name: string;
  folder: string;
  size: number;
  modified_at: string | null;
  modified_by: string | null;
  web_url: string | null;
};
type Part = { key: PartKey; title: string; can_add: boolean; can_delete: boolean; files: OrderFile[] };
// suggested_path: for an order with no folder, a client folder in OneDrive named after its organization.
export type Listing = { set_up: boolean; path: string | null; suggested_path?: string | null; web_url?: string | null; parts: Part[] };

const HINTS: Record<Part["key"], string> = {
  artwork: "Seen by the factory and the club.",
  margen: "MARGEN only: never shown to the factory or the club.",
  document: "From the factory, to approve before the artwork. Never shown to the club.",
  factory_artwork: "From the factory, to approve before production. Never shown to the club.",
  factory: "Anything else from the factory, such as templates. Never shown to the club.",
};

export { call, filesKey, sendFile } from "./orderFileUpload";

// "USA\LANAKILA\" as typed or pasted from Explorer, as the database keeps it: "USA/LANAKILA".
export const cleanFolderPath = (path: string) =>
  path
    .split(/[\\/]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join("/");

export const fileSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// One file being added: its bytes sent so far, and how it ended.
type Upload = { key: string; name: string; size: number; sent: number; state: "waiting" | "sending" | "done" | "failed"; error?: string };
// How many files go up at the same time: more doesn't make a home or office connection faster.
const AT_ONCE = 3;

// Runs each job, AT_ONCE at a time, until all are done.
async function inParallel(jobs: (() => Promise<void>)[]) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job();
  }));
}

export function OrderFiles({ order }: { order: Order }) {
  const { role } = useSignedIn();
  const admin = role === "admin";
  const files = useQuery({ queryKey: filesKey(order.id), queryFn: () => call<Listing>({ action: "list", order_id: order.id }) });
  const [choosing, setChoosing] = useState(false);
  const data = files.data;
  const approvals = useOrderApprovals(order, role === "admin" || role === "factory").data ?? null;

  return (
    <>
      <div className="section-head">
        <h2>Files</h2>
        {admin && data?.set_up && !choosing && (
          <>
            {data.web_url && (
              <a className="button small" href={data.web_url} target="_blank" rel="noreferrer">
                Open in OneDrive
              </a>
            )}
            <button type="button" className="small" onClick={() => setChoosing(true)}>
              Change folder
            </button>
          </>
        )}
      </div>
      {files.isPending ? (
        <p className="muted">Loading the files…</p>
      ) : files.isError ? (
        <p className="error-text">Couldn't load the files: {files.error.message}</p>
      ) : !data?.set_up || choosing ? (
        admin ? (
          <FolderForm order={order} current={data?.path ?? null} suggested={data?.suggested_path ?? null} close={data?.set_up ? () => setChoosing(false) : undefined} />
        ) : (
          <p className="muted">No files yet.</p>
        )
      ) : (
        <>
          {admin && (
            <p className="muted small">
              In OneDrive: CLIENTS / {data.path?.split("/").join(" / ")} / {order.margen_order_id}
            </p>
          )}
          {data.parts.map((part) => (
            <FilePart key={part.key} order={order} part={part} admin={admin} approvals={approvals} />
          ))}
        </>
      )}
    </>
  );
}

// Where the order's folder goes: the client's folder under CLIENTS, picked from those already there or typed.
// suggested: a client folder found in OneDrive with the organization's name.
export function FolderForm({ order, current, suggested = null, close }: { order: Order; current: string | null; suggested?: string | null; close?: () => void }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  // Starts from the order's folder, or its organization's.
  const organizationPath = useQuery({
    queryKey: ["organizationFolder", order.organization_id],
    enabled: !current && Boolean(order.organization_id),
    queryFn: async () =>
      (
        unwrap(await supabase.from("organizations").select("onedrive_path").eq("id", order.organization_id!).maybeSingle()) as {
          onedrive_path: string | null;
        } | null
      )?.onedrive_path ?? null,
  });
  const [typed, setTyped] = useState<string | null>(null);
  const path = typed ?? current ?? organizationPath.data ?? suggested ?? "";
  const usingSuggested = typed === null && !current && !organizationPath.data && Boolean(suggested);
  const [saving, setSaving] = useState(false);

  // The folders under what's typed so far, to pick from: countries first, then that country's clients.
  const parent = cleanFolderPath(path.replace(/[^\\/]*$/, ""));
  const suggestions = useQuery({
    queryKey: ["onedriveFolders", parent],
    queryFn: () => call<{ folders: string[] }>({ action: "folders", path: parent }),
    staleTime: 60_000,
  });

  const save = async () => {
    const clean = cleanFolderPath(path);
    if (!clean) return notify("error", "Say which client folder, e.g. USA/LANAKILA.");
    setSaving(true);
    try {
      await call({ action: "setup", order_id: order.id, path: clean });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: filesKey(order.id) }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["organizationFolder"] }),
      ]);
      notify("success", `Order ${order.margen_order_id}'s folders are in OneDrive, under ${clean}.`);
      close?.();
    } catch (e) {
      notify("error", `Couldn't set up the order's folders: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="muted small">
        {close
          ? "Moving the order's folder takes its files with it."
          : "The client's folder in OneDrive, under CLIENTS. The order gets its own folder in it, with MARGEN Files/Artwork and Factory Files."}
      </p>
      {usingSuggested && <p className="muted small">Found in OneDrive: a folder named after {order.organization?.name ?? order.organization_name ?? "the club"}.</p>}
      <label>
        Client folder
        <input
          name="onedrive_path"
          value={path}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="e.g. USA/LANAKILA"
          list="onedrive-folders"
          autoComplete="off"
          maxLength={200}
          required
        />
        <datalist id="onedrive-folders">
          {suggestions.data?.folders.map((name) => (
            <option key={name} value={parent ? `${parent}/${name}` : name} />
          ))}
        </datalist>
      </label>
      {path && (
        <p className="muted small">
          Folder: CLIENTS / {cleanFolderPath(path).split("/").join(" / ")} / {order.margen_order_id}. If it&apos;s already there, it&apos;s
          used as it is, with its files.
        </p>
      )}
      <div className="form-actions">
        <button type="submit" className="primary" disabled={saving}>
          {saving ? "Setting up…" : close ? "Move the folder" : "Create the folders"}
        </button>
        {close && (
          <button type="button" onClick={close} disabled={saving}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

// The parts whose files MARGEN approves, with the step each is for.
const APPROVED_PARTS: Partial<Record<PartKey, ApprovalStep>> = { document: "document", factory_artwork: "artwork" };

function FilePart({ order, part, admin, approvals }: { order: Order; part: Part; admin: boolean; approvals: Approvals | null }) {
  const step = APPROVED_PARTS[part.key];
  const toApprove = step ? (approvals?.[step] ?? null) : null;
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const ask = useConfirm();
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [over, setOver] = useState(false);
  const busyUploading = uploads.some((u) => u.state === "waiting" || u.state === "sending");
  const [busy, setBusy] = useState<string | null>(null);
  // The files, and the order's history, which lists files added and deleted here.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: filesKey(order.id) }),
      queryClient.invalidateQueries({ queryKey: ["orderEvents", order.id] }),
    ]);

  const change = (key: string, patch: Partial<Upload>) => setUploads((all) => all.map((u) => (u.key === key ? { ...u, ...patch } : u)));

  // Adds the files, AT_ONCE at a time, each with its own progress. One that fails doesn't stop the others.
  const upload = async (chosen: FileList | File[] | null) => {
    const list = [...(chosen ?? [])].filter((f) => f.size > 0);
    if (!list.length) return;
    const batch: Upload[] = list.map((f, n) => ({ key: `${Date.now()}-${n}-${f.name}`, name: f.name, size: f.size, sent: 0, state: "waiting" }));
    // Finished rows from an earlier batch make way for the new one.
    setUploads((all) => [...all.filter((u) => u.state === "waiting" || u.state === "sending"), ...batch]);
    let failed = 0;
    await inParallel(
      list.map((file, n) => async () => {
        const key = batch[n].key;
        change(key, { state: "sending" });
        try {
          await addOrderFile(order.id, part.key, file, (sent) => change(key, { sent }));
          change(key, { state: "done", sent: file.size });
        } catch (e) {
          failed += 1;
          change(key, { state: "failed", error: e instanceof Error ? e.message : String(e) });
        }
      }),
    );
    await refresh();
    const added = list.length - failed;
    if (failed) notify("error", `Added ${plural(added, "file")} to ${part.title}; ${plural(failed, "file")} couldn't be added. Try those again.`);
    else notify("success", `Added ${added === 1 ? list[0].name : plural(added, "file")} to ${part.title}.`);
    // Done files leave the list (they're in the files below now); failed ones stay, with why.
    setUploads((all) => all.filter((u) => u.state !== "done"));
  };

  const download = async (file: OrderFile) => {
    setBusy(file.id);
    try {
      await downloadOrderFile(order.id, file.id);
    } catch (e) {
      notify("error", `Couldn't download ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const remove = async (file: OrderFile) => {
    if (!(await ask(`Delete ${file.name}? It goes to the OneDrive recycle bin, where it can be restored.`))) return;
    setBusy(file.id);
    try {
      await call({ action: "delete", order_id: order.id, item_id: file.id });
      notify("success", `Deleted ${file.name}.`);
      await refresh();
    } catch (e) {
      notify("error", `Couldn't delete ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className={`file-part${part.can_add ? " can-drop" : ""}${over ? " drop-over" : ""}`}
      onDragOver={(e) => {
        if (!part.can_add || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        if (!part.can_add) return;
        e.preventDefault();
        setOver(false);
        void upload(e.dataTransfer.files);
      }}
    >
      <div className="section-head">
        <h3>{part.title}</h3>
        {step && admin && toApprove && toApprove.files.length > 0 && <ApproveHere order={order} step={step} approvals={approvals!} />}
        {part.can_add && (
          <label className="button small">
            Add files
            <input
              type="file"
              multiple
              hidden
              onChange={(e) => {
                void upload(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      {admin && <p className="muted small">{HINTS[part.key]}</p>}
      {part.can_add && (
        <p className={`drop-hint small${over ? "" : " muted"}`}>{over ? `Drop to add to ${part.title}` : "Or drop files here."}</p>
      )}
      {uploads.length > 0 && <UploadList uploads={uploads} sending={busyUploading} />}
      {part.files.length === 0 ? (
        <p className="muted small">No files.</p>
      ) : (
        <ul className="file-list">
          {part.files.map((file) => (
            <li key={file.id}>
              <span className="file-name">
                {file.folder && <span className="muted">{file.folder} / </span>}
                {file.web_url ? (
                  <a href={file.web_url} target="_blank" rel="noreferrer">
                    {file.name}
                  </a>
                ) : (
                  file.name
                )}
              </span>
              {isApproved(toApprove, file.id) && <span className="ok-text small">✓ Approved</span>}
              {admin && toApprove && !isApproved(toApprove, file.id) && !toApprove.files.some((f) => f.item_id === file.id) && (
                <span className="muted small">Can&apos;t be approved: add it here, not straight in OneDrive</span>
              )}
              <span className="muted small">
                {fileSize(file.size)}
                {file.modified_at && ` · ${formatDate(file.modified_at)}`}
                {file.modified_by && ` · ${file.modified_by}`}
              </span>
              <span className="file-actions">
                <button type="button" className="small" disabled={busy === file.id} onClick={() => void download(file)}>
                  Download
                </button>
                {part.can_delete && !isApproved(toApprove, file.id) && (
                  <button type="button" className="small danger" disabled={busy === file.id} onClick={() => void remove(file)}>
                    Delete
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The files being added, each with a bar that fills as its bytes go up, and the whole batch's total above.
function UploadList({ uploads, sending }: { uploads: Upload[]; sending: boolean }) {
  const total = uploads.reduce((n, u) => n + u.size, 0);
  const sent = uploads.reduce((n, u) => n + u.sent, 0);
  return (
    <div className="upload-list" aria-live="polite">
      {sending && uploads.length > 1 && (
        <p className="muted small">
          Adding {plural(uploads.length, "file")}: {fileSize(sent)} of {fileSize(total)}. Keep this page open until they&apos;re done.
        </p>
      )}
      <ul>
        {uploads.map((u) => {
          const share = u.size ? u.sent / u.size : 0;
          return (
            <li key={u.key} className={`upload ${u.state}`}>
              <div className="upload-line">
                <span className="file-name">{u.name}</span>
                <span className="muted small">
                  {u.state === "waiting"
                    ? "Waiting…"
                    : u.state === "failed"
                      ? (u.error ?? "Couldn't be added.")
                      : u.state === "done"
                        ? "Added"
                        : u.sent === 0
                          ? "Starting…"
                          : `${fileSize(u.sent)} of ${fileSize(u.size)} · ${Math.floor(share * 100)}%`}
                </span>
              </div>
              <progress value={u.state === "waiting" ? 0 : u.sent} max={u.size || 1} aria-label={`${u.name} upload`} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Approving a file from its own part, as at the top of the order.
function ApproveHere({ order, step, approvals }: { order: Order; step: ApprovalStep; approvals: Approvals }) {
  const [approving, setApproving] = useState(false);
  if (approvalStepOf(order) !== step) return null;
  return (
    <>
      <button type="button" className="small primary" onClick={() => setApproving(true)}>
        Approve {step === "document" ? documentLabel(approvals) : "artwork"}
      </button>
      {approving && <ApproveFiles order={order} step={step} approvals={approvals} onClose={() => setApproving(false)} />}
    </>
  );
}
