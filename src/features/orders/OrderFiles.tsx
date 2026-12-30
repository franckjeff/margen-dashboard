import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { type Order, useOrderHistory } from "../../data/queries";
import { formatDate, plural } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";
import { folderLabel, folderParts, folderProblem, isPrivate } from "../../../supabase/functions/_shared/orderFolders";
import { type Approvals, ApproveFiles, approvalStepOf, documentLabel, isApproved, useOrderApprovals } from "./OrderApprovals";
import { addOrderFile, call, downloadOrderFile, filesKey, inParallel } from "./orderFileUpload";
import { type OrderFile, type Part, useOrderFiles } from "./useOrderFiles";

// The order's files in the business OneDrive (see the onedrive edge function): MARGEN's and the
// factory's (its job sheet or PI, its artwork and others), each to the people the function allows. Files added straight in
// OneDrive show up here too, and can be approved like the others.

const HINTS: Record<Part["key"], string> = {
  margen: "Seen by the factory and the club. Keep prices, quotes and invoices out.",
  factory: "Job sheet or PI, artwork and anything else the factory sends. The club never sees these.",
};

export { call, filesKey, sendFile } from "./orderFileUpload";

// "USA\LANAKILA\" as typed or pasted from Explorer, as the database keeps it: "USA/LANAKILA".
export const cleanFolderPath = (path: string) => folderParts(path).join("/");

export const fileSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// What a file is, from the end of its name: "PDF", "AI", at most four letters.
export const fileKind = (name: string) => (name.match(/\.([a-z0-9]{1,4})$/i)?.[1] ?? "file").toUpperCase();

// One file being added: its bytes sent so far, and how it ended.
type Upload = { key: string; name: string; size: number; sent: number; state: "waiting" | "sending" | "done" | "failed"; error?: string };
export function OrderFiles({ order }: { order: Order }) {
  const { role } = useSignedIn();
  const admin = role === "admin";
  const files = useOrderFiles(order);
  const [choosing, setChoosing] = useState(false);
  const data = files.data;
  const approvals = useOrderApprovals(order, role === "admin" || role === "factory").data ?? null;

  return (
    <section className="order-files">
      <div className="section-head">
        <h2>Files</h2>
        {admin && data?.set_up && !choosing && (
          <div className="section-actions">
            <button type="button" className="link-button" onClick={() => setChoosing(true)}>
              Move folder
            </button>
            {data.web_url && (
              <a className="button" href={data.web_url} target="_blank" rel="noreferrer" title={`${folderLabel(data.path ?? "")} / ${order.margen_order_id}`}>
                Open in OneDrive
              </a>
            )}
          </div>
        )}
      </div>
      <div className="card">
        {files.isPending ? (
          <p className="empty">Loading the files…</p>
        ) : files.isError ? (
          <p className="empty error-text">Couldn't load the files: {files.error.message}</p>
        ) : !data?.set_up || choosing ? (
          admin ? (
            <div className="folder-form">
              <FolderForm order={order} current={data?.path ?? null} suggested={data?.suggested_path ?? null} closeNames={data?.close_paths} close={data?.set_up ? () => setChoosing(false) : undefined} />
            </div>
          ) : (
            <p className="empty">No files yet.</p>
          )
        ) : (
          <div className="file-parts">
            {data.parts.map((part) => (
              <FilePart key={part.key} order={order} part={part} admin={admin} approvals={approvals} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// A saved folder to start from: not one that names only a country.
const usable = (path: string | null | undefined) => (path && !folderProblem(path) ? path : null);

// Where the order's folder goes: a client's folder under CLIENTS or an event's under ORDERS_EVENT, picked from those
// already there or typed. suggested: the client folder with the organization's name; closeNames: those with a close one.
export function FolderForm({
  order,
  current,
  suggested = null,
  closeNames = [],
  close,
}: {
  order: Order;
  current: string | null;
  suggested?: string | null;
  closeNames?: string[];
  close?: () => void;
}) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  // Starts from the order's folder, or its organization's.
  const organizationPath = useQuery({
    queryKey: ["organizationFolder", order.organization_id],
    enabled: !usable(current) && Boolean(order.organization_id),
    queryFn: async () =>
      (
        unwrap(await supabase.from("organizations").select("onedrive_path").eq("id", order.organization_id!).maybeSingle()) as {
          onedrive_path: string | null;
        } | null
      )?.onedrive_path ?? null,
  });
  const [typed, setTyped] = useState<string | null>(null);
  const saved = usable(current) ?? usable(organizationPath.data);
  const path = typed ?? saved ?? suggested ?? "";
  const usingSuggested = typed === null && !saved && Boolean(suggested);
  const problem = folderProblem(path);
  const [saving, setSaving] = useState(false);

  // The folders under what's typed so far, to pick from: countries first, then that country's clients.
  const parent = cleanFolderPath(path.replace(/[^\\/]*$/, ""));
  const suggestions = useQuery({
    queryKey: ["onedriveFolders", parent],
    queryFn: () => call<{ folders: string[] }>({ action: "folders", path: parent }),
    staleTime: 60_000,
  });

  // A folder that isn't there yet, only when the list of those that are has come: a typing slip would make a second one.
  const names = folderParts(path);
  const isNew = !problem && suggestions.data && !suggestions.data.folders.some((f) => f.toLowerCase() === names[names.length - 1].toLowerCase());

  const save = async () => {
    const clean = cleanFolderPath(path);
    if (problem) return notify("error", problem);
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
          : "The client's folder in OneDrive (country, then client), or the event's in ORDERS_EVENT. The order gets its own folder in it, with MARGEN Files and Factory Files."}
      </p>
      {usingSuggested && <p className="muted small">Found in OneDrive: a folder named after {order.organization?.name ?? order.organization_name ?? "the club"}.</p>}
      {closeNames.length > 0 && !saved && (
        <div className="folder-choices">
          <span className="muted small">Close names in OneDrive:</span>
          {closeNames.map((name) => (
            <button key={name} type="button" className="small" onClick={() => setTyped(name)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <label>
        Client or event folder
        <input
          name="onedrive_path"
          value={path}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="e.g. USA/LANAKILA or ORDERS_EVENT/HANO HANO"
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
          {problem ?? (
            <>
              Folder: {folderLabel(path)} / {order.margen_order_id}.{" "}
              {isNew ? `${names[names.length - 1]} isn't in OneDrive yet: it will be made.` : "If it's already there, it's used as it is, with its files."}
            </>
          )}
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

function FilePart({ order, part, admin, approvals }: { order: Order; part: Part; admin: boolean; approvals: Approvals | null }) {
  // What MARGEN approves is among the factory's files: its job sheet or PI, then its artwork.
  const toApprove = part.key === "factory" ? approvals : null;
  const approvedAs = (id: string) =>
    isApproved(toApprove?.document ?? null, id) ? documentLabel(toApprove) : isApproved(toApprove?.artwork ?? null, id) ? "artwork" : null;
  // Files waiting for approval that were added as the job sheet, PI or artwork say so. Others there may be templates.
  const step = approvalStepOf(order);
  const history = useOrderHistory(order.id, admin && Boolean(toApprove && step)).data;
  const sentAs = step === "document" ? "document" : "factory_artwork";
  const waitingAs = (file: OrderFile) =>
    step && toApprove?.[step]?.files.some((f) => f.item_id === file.id) && history?.some((e) => e.action === "file_added" && e.changes.part?.to === sentAs && e.changes.name?.to === file.name)
      ? step === "document" ? documentLabel(toApprove) : "artwork"
      : null;
  // Approved files that aren't in the folder any more, such as one replaced by another copy in OneDrive.
  const gone = (["document", "artwork"] as const).flatMap((s) =>
    (toApprove?.[s]?.approved?.files ?? []).filter((a) => !part.files.some((f) => f.id === a.item_id)).map((a) => ({ ...a, as: s === "document" ? documentLabel(toApprove) : "artwork" })),
  );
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
      <h3>{part.title}</h3>
      {admin && <p className="muted small">{HINTS[part.key]}</p>}
      {uploads.length > 0 && <UploadList uploads={uploads} sending={busyUploading} />}
      {part.files.length > 0 && (
        <ul className="file-rows">
          {part.files.map((file) => {
            const approved = approvedAs(file.id);
            const waiting = approved ? null : waitingAs(file);
            const kind = fileKind(file.name);
            return (
              <li key={file.id}>
                <span className="file-kind" aria-hidden="true">
                  {kind}
                </span>
                <div className="file-about">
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
                  <span className="muted small">{[file.modified_by, file.modified_at && formatDate(file.modified_at), fileSize(file.size)].filter(Boolean).join(", ")}</span>
                  {approved && <span className="file-tag">Approved {approved}</span>}
                  {waiting && <span className="file-tag waits">{waiting[0].toUpperCase() + waiting.slice(1)} to approve</span>}
                  {admin && part.key === "margen" && isPrivate(file.folder) && <span className="file-tag private">Only MARGEN sees this</span>}
                </div>
                <span className="file-actions">
                  <button type="button" className="icon-action" aria-label={`Download ${file.name}`} title="Download" disabled={busy === file.id} onClick={() => void download(file)}>
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M10 3v9m-4-4 4 4 4-4M4 16.5h12" />
                    </svg>
                  </button>
                  {part.can_delete && !approved && (
                    <button type="button" className="icon-action danger" aria-label={`Delete ${file.name}`} title="Delete" disabled={busy === file.id} onClick={() => void remove(file)}>
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <path d="M4 5.5h12M8 5V3.5h4V5M5.5 5.5l.8 11h7.4l.8-11M8.5 8.5v5M11.5 8.5v5" />
                      </svg>
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {gone.map((f) => (
        <p key={f.item_id} className="muted small">
          The approved {f.as}, {f.name}, was moved or replaced in OneDrive.
        </p>
      ))}
      {admin && toApprove && <ApproveHere order={order} approvals={toApprove} />}
      {part.can_add ? (
        <label className="file-drop">
          {part.files.length === 0 && !over && <strong>No files yet</strong>}
          <span>
            {over ? (
              `Drop to add to ${part.title}`
            ) : (
              <>
                Drop files here, or <span className="file-choose">choose files</span>
              </>
            )}
          </span>
          <input
            type="file"
            className="sr-only"
            aria-label={`Add files to ${part.title}`}
            multiple
            onChange={(e) => {
              void upload(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      ) : (
        part.files.length === 0 && <p className="muted">No files yet.</p>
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

// Approving from the factory's files, as at the top of the order.
function ApproveHere({ order, approvals }: { order: Order; approvals: Approvals }) {
  const [approving, setApproving] = useState(false);
  const step = approvalStepOf(order);
  if (!step || !approvals[step]?.files.length) return null;
  return (
    <>
      <button type="button" className="primary step-button" onClick={() => setApproving(true)}>
        Approve {step === "document" ? documentLabel(approvals) : "artwork"}
      </button>
      {approving && <ApproveFiles order={order} step={step} approvals={approvals} onClose={() => setApproving(false)} />}
    </>
  );
}
