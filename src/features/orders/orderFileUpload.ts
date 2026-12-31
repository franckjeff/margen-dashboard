import { supabase } from "../../lib/supabase";

// Talking to the onedrive edge function, and sending files to an order's folder through it.

// The parts of an order's files, and what a factory's file can be added as.
export type PartKey = "margen" | "factory";
export type AddedAs = PartKey | "document" | "factory_artwork";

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
// A piece that didn't get through, but may the next time: the connection dropped, or OneDrive was busy.
class Dropped extends Error {}
const DROPPED = "The connection dropped during the upload. Check your internet, then try again.";
// How long to wait before each new try, in milliseconds.
const WAITS = [1000, 3000, 8000];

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
      xhr.status >= 200 && xhr.status < 300
        ? resolve(xhr.responseText)
        : reject(new (xhr.status === 429 || xhr.status >= 500 ? Dropped : Error)(`OneDrive stopped the upload (${xhr.status}).`));
    xhr.onerror = () => reject(new Dropped(DROPPED));
    xhr.send(file.slice(start, end));
  });
}

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Cancelled."));
    const stop = () => {
      clearTimeout(timer);
      reject(new Error("Cancelled."));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });

// Where OneDrive wants the upload to carry on from; "ended" when it no longer knows it; null when it can't be reached.
async function carryOnFrom(url: string, size: number): Promise<number | "ended" | null> {
  try {
    const answer = await fetch(url);
    if (answer.status === 404 || answer.status === 410) return "ended";
    if (!answer.ok) return null;
    const next = ((await answer.json()) as { nextExpectedRanges?: string[] }).nextExpectedRanges?.[0];
    const start = Number.parseInt(next ?? "", 10);
    return start >= 0 && start < size ? start : "ended";
  } catch {
    return null;
  }
}

// signal stops it part way. A dropped connection is tried again a few times, from where OneDrive says it stopped.
export async function sendFile(url: string, file: File, progress: (sent: number) => void, signal?: AbortSignal): Promise<string | null> {
  let answer = "";
  let tries = 0;
  for (let start = 0; start < file.size; ) {
    const end = Math.min(start + PIECE, file.size);
    try {
      answer = await sendPiece(url, file, start, end, progress, signal);
      progress(end);
      start = end;
      tries = 0;
    } catch (problem) {
      if (!(problem instanceof Dropped)) throw problem;
      // The browser refuses a file that was saved or moved after it was chosen, which looks just like a dropped connection.
      await file.slice(0, 1).arrayBuffer().catch(() => {
        throw new Error(`${file.name} was changed or moved after you chose it. Save and close it, then choose it again.`);
      });
      let next: number | "ended" | null = null;
      while (next === null) {
        if (tries >= WAITS.length) throw problem;
        await pause(WAITS[tries++], signal);
        next = await carryOnFrom(url, file.size);
      }
      // Nothing left to carry on with. After the last piece, the file most likely arrived and only the answer was lost.
      if (next === "ended") {
        throw new Error(
          end === file.size
            ? "The connection dropped at the very end, so the file may have arrived. Look in the folder before trying again."
            : "OneDrive ended the upload. Try again.",
          { cause: problem },
        );
      }
      start = next;
      progress(start);
    }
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

// Adds a file to an order, and records who added it (OneDrive only knows the app). When that fails twice the file is still
// there: opening the order records it, in nobody's name.
export async function addOrderFile(orderId: string, part: AddedAs, file: File, progress: (sent: number) => void) {
  const { upload_url } = await call<{ upload_url: string }>({ action: "upload", order_id: orderId, part, name: file.name, size: file.size });
  const itemId = await sendFile(upload_url, file, progress);
  if (!itemId) return;
  const record = () => call({ action: "uploaded", order_id: orderId, part, item_id: itemId });
  await record().catch(record).catch(() => {});
}

// Opens a file of an order through a short-lived link.
export async function downloadOrderFile(orderId: string, itemId: string) {
  const { url } = await call<{ url: string }>({ action: "download", order_id: orderId, item_id: itemId });
  window.location.assign(url);
}
