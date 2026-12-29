import { supabase } from "../../lib/supabase";

// Talking to the onedrive edge function, and sending files to an order's folder through it.

export type PartKey = "artwork" | "margen" | "document" | "factory_artwork" | "factory";

export const filesKey = (orderId: string) => ["orderFiles", orderId] as const;

// The function's own explanation when it refuses, e.g. "Only admins can do that."
export async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("onedrive", { body });
  if (error) {
    const reply = await (error.context as Response | undefined)?.json?.().catch(() => null);
    throw new Error(reply?.error ?? error.message);
  }
  return data as T;
}

// Sends a file to the upload link the function gave, in pieces of 10 MB (OneDrive wants multiples of 320 KB), and
// gives back OneDrive's id for it. progress gets the bytes sent so far as they go (fetch can't report that, hence XHR).
const PIECE = 32 * 320 * 1024;
function sendPiece(url: string, file: File, start: number, end: number, progress: (sent: number) => void, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Cancelled."));
    const xhr = new XMLHttpRequest();
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.onabort = () => reject(new Error("Cancelled."));
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Range", `bytes ${start}-${end - 1}/${file.size}`);
    xhr.upload.onprogress = (e) => progress(start + e.loaded);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.responseText) : reject(new Error(`OneDrive stopped the upload (${xhr.status}).`));
    xhr.onerror = () => reject(new Error("The connection dropped during the upload."));
    xhr.send(file.slice(start, end));
  });
}
// signal stops it part way.
export async function sendFile(url: string, file: File, progress: (sent: number) => void, signal?: AbortSignal): Promise<string | null> {
  let answer = "";
  for (let start = 0; start < file.size; start += PIECE) {
    const end = Math.min(start + PIECE, file.size);
    answer = await sendPiece(url, file, start, end, progress, signal);
    progress(end);
  }
  // The last piece's answer is the file itself.
  try {
    return (JSON.parse(answer) as { id?: string }).id ?? null;
  } catch {
    return null;
  }
}

// How many files go up at the same time: more doesn't make a home or office connection faster.
const AT_ONCE = 3;

// Runs each job, AT_ONCE at a time, until all are done.
export async function inParallel(jobs: (() => Promise<void>)[]) {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job();
  }));
}

// Adds a file to a part of an order, and records who added it (OneDrive only knows the app). A job sheet, PI or factory
// artwork can only be approved once it's recorded, so for those a failure there is a failure.
export async function addOrderFile(orderId: string, part: PartKey, file: File, progress: (sent: number) => void) {
  const { upload_url } = await call<{ upload_url: string }>({ action: "upload", order_id: orderId, part, name: file.name, size: file.size });
  const itemId = await sendFile(upload_url, file, progress);
  const toApprove = part === "document" || part === "factory_artwork";
  try {
    if (!itemId) throw new Error("OneDrive didn't say where the file is.");
    await call({ action: "uploaded", order_id: orderId, part, item_id: itemId });
  } catch {
    if (toApprove) throw new Error("It was sent, but not recorded, so it can't be approved. Add it again.");
  }
}

// Opens a file of an order through a short-lived link.
export async function downloadOrderFile(orderId: string, itemId: string) {
  const { url } = await call<{ url: string }>({ action: "download", order_id: orderId, item_id: itemId });
  window.location.assign(url);
}
