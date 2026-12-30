import { supabase } from "../../lib/supabase";
import { sendFile } from "../orders/orderFileUpload";

// Talking to the design-files edge function.

export type FolderRef = { id: string; name: string };
export type Access = {
  designer_id: string | null;
  designer_name: string | null;
  state: string | null;
  location_id: string | null;
  folder_id: string | null;
  root_id: string | null;
  path: string | null;
  can_add: boolean;
  can_choose: boolean;
  can_delete: boolean;
  can_send: boolean;
  reviewer_id: string | null;
  reviewer_name: string | null;
};
export type Version = FolderRef & { items: number; status: "in_review" | "changes_requested" | "approved" | null };
export type ReviewFile = { id: string; name: string; size: number; preview: string | null; large: string | null; sent: boolean };
export type Overview = {
  access: Access;
  needs_folder: boolean;
  problem?: string;
  web_url?: string | null;
  // The folders from the approved one down to the task's.
  trail?: FolderRef[];
  versions?: Version[];
  review?: { id: string; files: ReviewFile[]; changed: string[] } | null;
  latest_files?: string[];
  // The latest version is still exactly what changes were asked for.
  latest_unchanged?: boolean;
};
export type DesignFile = { id: string; name: string; size: number; modified_at: string | null; added_by: string | null; preview: string | null; can_delete: boolean };
export type SubFolder = FolderRef & { items: number; can_delete: boolean };
export type Folder = FolderRef & { web_url: string | null; can_add: boolean; folders: SubFolder[]; files: DesignFile[] };
export type Picking = { id: string; path?: string; trail: FolderRef[]; folders: FolderRef[]; refused?: string | null; prices?: boolean };

// The function's own explanation when it refuses, e.g. "That folder isn't inside the approved one."
export async function callDesigns<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("design-files", { body });
  if (error) {
    const reply = await (error.context as Response | undefined)?.json?.().catch(() => null);
    throw new Error(reply?.error ?? error.message);
  }
  return data as T;
}

export const showPath = (path: string | null | undefined) => (path ?? "").split("/").join(" / ");

// Adds a file to a folder, and records who added it. Gives back its name there: OneDrive numbers it when the name is
// taken, unless replace is set, which puts it in place of the file with that name.
export async function addDesignFile(taskId: string, folderId: string, file: File, replace: boolean, progress: (sent: number) => void, signal: AbortSignal) {
  const { upload_url, replaces = false } = await callDesigns<{ upload_url: string; replaces?: boolean }>({
    action: "upload",
    task_id: taskId,
    folder_id: folderId,
    name: file.name,
    size: file.size,
    ...(replace ? { replace } : {}),
  });
  const itemId = await sendFile(upload_url, file, progress, signal);
  if (!itemId) return { name: file.name, replaced: replaces };
  // It's in OneDrive either way: without this it only shows no name for who added it.
  const saved = await callDesigns<{ name: string }>({ action: "uploaded", task_id: taskId, item_id: itemId, ...(replaces ? { replaced: true } : {}) }).catch(() => null);
  return { name: saved?.name ?? file.name, replaced: replaces };
}

export async function openDesignFile(taskId: string, itemId: string) {
  const { url } = await callDesigns<{ url: string }>({ action: "download", task_id: taskId, item_id: itemId });
  window.location.assign(url);
}

// A new task folder's name, from the task's title: without what OneDrive refuses.
export const folderNameFrom = (title: string) =>
  title
    .replace(/["*:<>?/\\|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80)
    .replace(/^[.~\s]+|[.\s]+$/g, "");
