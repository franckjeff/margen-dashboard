import { supabase } from "./supabase";

// Pictures in formatted text (see the files migration and the files edge function). The text keeps only each
// picture's id, as <img data-file="…">; showing it takes a link the files function hands out, valid for an hour, and
// only to people who can see the call or task the picture belongs to.

// What a picture belongs to: the call or task whose text it's in.
export type PictureOwner = { call_id: string } | { task_id: string };

export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_SIDE = 2000;
const MAX_BYTES = 10 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isPictureId = (id: string | null | undefined): id is string => Boolean(id && UUID.test(id));

// The function's own explanation when it refuses, e.g. "You can't add pictures here."
async function failure(error: { message: string; context?: unknown }): Promise<Error> {
  const reply = await (error.context as Response | undefined)?.json?.().catch(() => null);
  return new Error(reply?.error ?? error.message);
}

// Links are kept for 50 minutes, a little less than they last. Ids asked for at the same moment go in one request.
const LINK_MINUTES = 50;
const links = new Map<string, { at: number; link: Promise<string | null> }>();
let waiting: { id: string; done: (link: string | null) => void }[] = [];

async function fetchLinks() {
  const batch = waiting;
  waiting = [];
  const ids = [...new Set(batch.map((w) => w.id))];
  let found: Record<string, string> = {};
  try {
    const { data, error } = await supabase.functions.invoke("files", { body: { action: "links", ids } });
    if (!error) found = (data as { links: Record<string, string> }).links ?? {};
  } catch {
    // Shown as missing.
  }
  for (const w of batch) w.done(found[w.id] ?? null);
  // A picture that couldn't be shown is asked for again next time.
  for (const id of ids) if (!found[id]) links.delete(id);
}

// A link to show the picture, or null when it can't be shown (removed, or not the user's to see).
export function pictureLink(id: string): Promise<string | null> {
  const kept = links.get(id);
  if (kept && Date.now() - kept.at < LINK_MINUTES * 60_000) return kept.link;
  const link = new Promise<string | null>((done) => {
    if (!waiting.length) setTimeout(fetchLinks, 0);
    waiting.push({ id, done });
  });
  links.set(id, { at: Date.now(), link });
  return link;
}

// Photos are made at most 2000 pixels on their longest side, as JPEG, before they're sent. PNGs (screenshots) stay
// PNG unless they're large, and GIFs are sent as they are, so they keep moving.
export async function shrinkPicture(file: File): Promise<File> {
  if (file.type === "image/gif" || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const keepPng = file.type === "image/png" && file.size < 2 * 1024 * 1024;
  if (scale === 1 && (keepPng || (file.type === "image/jpeg" && file.size < 1024 * 1024))) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return file;
  const type = keepPng ? "image/png" : "image/jpeg";
  if (type === "image/jpeg") {
    // Transparent parts become white, not black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  if (!blob || blob.size >= file.size) return file;
  const name = file.name.replace(/\.[^.]*$/, "") + (type === "image/png" ? ".png" : ".jpg");
  return new File([blob], name, { type });
}

// Stores a picture for a call or task and gives back its id, for the text.
export async function uploadPicture(file: File, owner: PictureOwner): Promise<string> {
  if (!PICTURE_TYPES.includes(file.type)) throw new Error("Only JPEG, PNG, WebP and GIF pictures can be added.");
  const small = await shrinkPicture(file);
  if (small.size > MAX_BYTES) throw new Error("The picture is too large: 10 MB at most.");
  const form = new FormData();
  form.append("file", small);
  for (const [key, value] of Object.entries(owner)) form.append(key, value);
  const { data, error } = await supabase.functions.invoke("files", { body: form });
  if (error) throw await failure(error);
  const id = (data as { id?: string }).id;
  if (!isPictureId(id)) throw new Error("The picture couldn't be stored.");
  // It shows straight away from the file itself until a link is needed.
  links.set(id, { at: Date.now(), link: Promise.resolve(URL.createObjectURL(small)) });
  return id;
}
