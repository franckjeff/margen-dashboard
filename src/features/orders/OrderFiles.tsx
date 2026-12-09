import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { expectRows, useDbAction } from "../../data/mutations";
import type { Order } from "../../data/queries";
import { formatDate, plural } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";

// The order's files in the business OneDrive (see the onedrive edge function): artwork, MARGEN's own files and the
// factory's job sheets, each to the people the function allows. Files added straight in OneDrive show up here too.

export type OrderFile = {
  id: string;
  name: string;
  folder: string;
  size: number;
  modified_at: string | null;
  modified_by: string | null;
  web_url: string | null;
};
type Part = { key: "artwork" | "margen" | "factory"; title: string; can_add: boolean; can_delete: boolean; files: OrderFile[] };
type Listing = { set_up: boolean; path: string | null; web_url?: string | null; parts: Part[] };

const HINTS: Record<Part["key"], string> = {
  artwork: "Seen by the factory and the club.",
  margen: "MARGEN only: never shown to the factory or the club.",
  factory: "Job sheets and templates from the factory. Never shown to the club.",
};

// The function's own explanation when it refuses, e.g. "Only admins can do that."
async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("onedrive", { body });
  if (error) {
    const reply = await (error.context as Response | undefined)?.json?.().catch(() => null);
    throw new Error(reply?.error ?? error.message);
  }
  return data as T;
}

// "USA\LANAKILA\" as typed or pasted from Explorer, as the database keeps it: "USA/LANAKILA".
export const cleanFolderPath = (path: string) =>
  path
    .split(/[\\/]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .join("/");

export const fileSize = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// Sends a file to the upload link the function gave, in pieces of 10 MB (OneDrive wants multiples of 320 KB), and
// gives back OneDrive's id for it.
const PIECE = 32 * 320 * 1024;
async function sendFile(url: string, file: File, progress: (done: number) => void): Promise<string | null> {
  let last: Response | null = null;
  for (let start = 0; start < file.size; start += PIECE) {
    const end = Math.min(start + PIECE, file.size);
    const res = await fetch(url, {
      method: "PUT",
      headers: { "Content-Range": `bytes ${start}-${end - 1}/${file.size}` },
      body: file.slice(start, end),
    });
    if (!res.ok) throw new Error(`OneDrive stopped the upload (${res.status}). Try again.`);
    progress(end / file.size);
    last = res;
  }
  // The last piece's answer is the file itself.
  const item = (await last?.json().catch(() => null)) as { id?: string } | null;
  return item?.id ?? null;
}

const filesKey = (orderId: string) => ["orderFiles", orderId] as const;

export function OrderFiles({ order }: { order: Order }) {
  const { role } = useSignedIn();
  const admin = role === "admin";
  const files = useQuery({ queryKey: filesKey(order.id), queryFn: () => call<Listing>({ action: "list", order_id: order.id }) });
  const [choosing, setChoosing] = useState(false);
  const data = files.data;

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
          <FolderForm order={order} current={data?.path ?? null} close={data?.set_up ? () => setChoosing(false) : undefined} />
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
            <FilePart key={part.key} order={order} part={part} admin={admin} />
          ))}
        </>
      )}
    </>
  );
}

// Where the order's folder goes: the client's folder under CLIENTS, picked from those already there or typed.
function FolderForm({ order, current, close }: { order: Order; current: string | null; close?: () => void }) {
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
  const path = typed ?? current ?? organizationPath.data ?? "";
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
          Folder: CLIENTS / {cleanFolderPath(path).split("/").join(" / ")} / {order.margen_order_id}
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

function FilePart({ order, part, admin }: { order: Order; part: Part; admin: boolean }) {
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const ask = useConfirm();
  const [uploading, setUploading] = useState<{ name: string; done: number } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // The files, and the order's history, which lists files added and deleted here.
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: filesKey(order.id) }),
      queryClient.invalidateQueries({ queryKey: ["orderEvents", order.id] }),
    ]);

  const upload = async (chosen: FileList | null) => {
    if (!chosen?.length) return;
    const list = [...chosen];
    try {
      for (const file of list) {
        setUploading({ name: file.name, done: 0 });
        const { upload_url } = await call<{ upload_url: string }>({
          action: "upload",
          order_id: order.id,
          part: part.key,
          name: file.name,
          size: file.size,
        });
        const itemId = await sendFile(upload_url, file, (done) => setUploading({ name: file.name, done }));
        // Records who added it (OneDrive only knows the app). The file is there either way.
        if (itemId) await call({ action: "uploaded", order_id: order.id, part: part.key, item_id: itemId }).catch(() => null);
      }
      notify("success", `Added ${list.length === 1 ? list[0].name : plural(list.length, "file")} to ${part.title}.`);
    } catch (e) {
      notify("error", `Couldn't add the file: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploading(null);
      await refresh();
    }
  };

  const download = async (file: OrderFile) => {
    setBusy(file.id);
    try {
      const { url } = await call<{ url: string }>({ action: "download", order_id: order.id, item_id: file.id });
      window.location.assign(url);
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
    <div className="file-part">
      <div className="section-head">
        <h3>{part.title}</h3>
        {part.key === "factory" && admin && part.files.length > 0 && <ApproveJobSheet order={order} />}
        {part.can_add && (
          <label className={`button small${uploading ? " disabled" : ""}`}>
            {uploading ? `Adding ${uploading.name}… ${Math.round(uploading.done * 100)}%` : "Add files"}
            <input
              type="file"
              multiple
              hidden
              disabled={Boolean(uploading)}
              onChange={(e) => {
                void upload(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
      </div>
      {admin && <p className="muted small">{HINTS[part.key]}</p>}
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
              <span className="muted small">
                {fileSize(file.size)}
                {file.modified_at && ` · ${formatDate(file.modified_at)}`}
                {file.modified_by && ` · ${file.modified_by}`}
              </span>
              <span className="file-actions">
                <button type="button" className="small" disabled={busy === file.id} onClick={() => void download(file)}>
                  Download
                </button>
                {part.can_delete && (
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

// Once an admin has checked the factory's job sheet against the order, production moves from Received to Accepted.
function ApproveJobSheet({ order }: { order: Order }) {
  const ask = useConfirm();
  const id = order.margen_order_id;
  const approve = useDbAction({
    tables: ["orders"],
    run: async () =>
      expectRows(
        unwrap(await supabase.from("orders").update({ production_status: "accepted" }).eq("id", order.id).select("id")),
        `Order ${id} wasn't changed. You may not have permission.`,
      ),
    success: () => `Approved the job sheet: production of order ${id} is now Accepted.`,
    failure: () => `Couldn't approve the job sheet of order ${id}`,
  });
  if (order.production_status !== "received") return null;
  return (
    <button
      type="button"
      className="small primary"
      disabled={approve.isPending}
      onClick={async () => {
        if (await ask(`Approve the job sheet of order ${id}? Production moves from Received to Accepted.`)) approve.mutate(undefined);
      }}
    >
      Approve job sheet
    </button>
  );
}
