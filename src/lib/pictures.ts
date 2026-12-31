import { supabase } from "./supabase";

// Pictures in formatted text (see the files migration and the files edge function). The text keeps only each
// picture's id, as <img data-file="…">; showing it takes a link the files function hands out, valid for an hour, and
// only to people who can see the call or task the picture belongs to.

// What a picture belongs to: the call or task whose text it's in, a bug report, or an item (its front image).
export type PictureOwner = { call_id: string } | { task_id: string } | { bug_report_id: string } | { item_id: string }
  | { social_post_id: string };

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
  // The files function makes at most 100 links at a time.
  const groups = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100));
  await Promise.all(
    groups.map(async (group) => {
      try {
        const { data, error } = await supabase.functions.invoke("files", { body: { action: "links", ids: group } });
        if (!error) found = { ...found, ...(data as { links: Record<string, string> }).links };
      } catch {
        // Shown as missing.
      }
    }),
  );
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

// An item's front image: JPEG, PNG or WebP, made at most 1600 pixels on its longest side before it's sent, keeping
// its type. The original isn't kept. Stored in R2 under items/<item>/ (see the item_images migration); adding one
// replaces the item's image before.
export const ITEM_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ITEM_IMAGE_SIDE = 1600;

export async function shrinkItemImage(file: File): Promise<File> {
  if (typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, ITEM_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return file;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, file.type, 0.9));
  // A browser that can't write this type hands back another one: keep the file as it was.
  if (!blob || blob.type !== file.type) return file;
  return new File([blob], file.name, { type: file.type });
}

export async function uploadItemImage(file: File, itemId: string): Promise<string> {
  if (!ITEM_IMAGE_TYPES.includes(file.type)) throw new Error("Only JPEG, PNG and WebP images can be added.");
  const small = await shrinkItemImage(file);
  if (small.size > MAX_BYTES) throw new Error("The image is too large: 10 MB at most.");
  const form = new FormData();
  form.append("file", small);
  form.append("item_id", itemId);
  const { data, error } = await supabase.functions.invoke("files", { body: form });
  if (error) throw await failure(error);
  const id = (data as { id?: string }).id;
  if (!isPictureId(id)) throw new Error("The image couldn't be stored.");
  links.set(id, { at: Date.now(), link: Promise.resolve(URL.createObjectURL(small)) });
  return id;
}

// The front images themselves, by id, for the order template: a link only shows a picture, it can't be read from the
// page. The files function gives at most 10 at a time; one it can't give is left out.
export async function itemPictures(ids: string[]): Promise<Record<string, Blob>> {
  const wanted = [...new Set(ids)];
  const groups = Array.from({ length: Math.ceil(wanted.length / 10) }, (_, i) => wanted.slice(i * 10, (i + 1) * 10));
  const found = await Promise.all(
    groups.map(async (group) => {
      const { data, error } = await supabase.functions.invoke("files", { body: { action: "item_pictures", ids: group } }).catch(() => ({ data: null, error: true }));
      const pictures = error ? {} : (data as { pictures: Record<string, { type: string; data: string }> }).pictures;
      return Object.entries(pictures).map(([id, p]) => [id, new Blob([Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0))], { type: p.type })] as const);
    }),
  );
  return Object.fromEntries(found.flat());
}

// Stores an athlete's profile photo, already cut to size (see photoCrop): the full one and its small copy together,
// in place of the photo before.
export async function uploadAthletePhoto({ full, small }: { full: File; small: File }, athleteId: string) {
  const form = new FormData();
  form.append("file", full);
  form.append("small", small);
  form.append("athlete_id", athleteId);
  const { data, error } = await supabase.functions.invoke("files", { body: form });
  if (error) throw await failure(error);
  const { id, small_id } = data as { id?: string; small_id?: string };
  if (!isPictureId(id) || !isPictureId(small_id)) throw new Error("The photo couldn't be stored.");
  links.set(id, { at: Date.now(), link: Promise.resolve(URL.createObjectURL(full)) });
  links.set(small_id, { at: Date.now(), link: Promise.resolve(URL.createObjectURL(small)) });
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

// Documents a bug report or task can carry besides pictures (see the bug_report_files and task_files migrations), known by their extension:
// the files function sets their type from it, as browsers don't always give one.
export const BUG_DOCUMENT_EXTENSIONS = ["pdf", "xlsx", "xls", "csv", "docx", "txt"];
export const isBugDocument = (file: Pick<File, "name">) => BUG_DOCUMENT_EXTENSIONS.includes(file.name.toLowerCase().split(".").pop() ?? "");
// For a file input on a bug report or task: pictures and those documents.
export const BUG_FILE_ACCEPT = [...PICTURE_TYPES, ...BUG_DOCUMENT_EXTENSIONS.map((e) => `.${e}`)].join(",");
export const BUG_FILE_KINDS = "pictures, or PDF, Excel, CSV, Word or text files";

// Stores a picture or document on a bug report or task and gives back its id. Pictures are made smaller first; documents go
// as they are.
export async function uploadFile(file: File, owner: { bug_report_id: string } | { task_id: string }): Promise<string> {
  if (PICTURE_TYPES.includes(file.type)) return uploadPicture(file, owner);
  if (!isBugDocument(file)) throw new Error(`Only ${BUG_FILE_KINDS} can be added.`);
  if (file.size > MAX_BYTES) throw new Error("The file is too large: 10 MB at most.");
  const form = new FormData();
  form.append("file", file);
  for (const [key, value] of Object.entries(owner)) form.append(key, value);
  const { data, error } = await supabase.functions.invoke("files", { body: form });
  if (error) throw await failure(error);
  const id = (data as { id?: string }).id;
  if (!isPictureId(id)) throw new Error("The file couldn't be stored.");
  return id;
}

// Pictures added to the text of a record not saved yet (a new task or call) wait here, under a stand-in id, and show
// from the file itself. Once the record is saved, storeHeldPictures stores them and swaps in their real ids.
const held = new Map<string, File>();
export function holdPicture(file: File): string {
  if (!PICTURE_TYPES.includes(file.type)) throw new Error("Only JPEG, PNG, WebP and GIF pictures can be added.");
  if (file.size > 4 * MAX_BYTES) throw new Error("The picture is too large: 10 MB at most.");
  const id = crypto.randomUUID();
  held.set(id, file);
  links.set(id, { at: Date.now(), link: Promise.resolve(URL.createObjectURL(file)) });
  return id;
}

// The text with its waiting pictures stored for their new owner, or null when it had none. A picture that can't be
// stored is left out of the text, and the error says how many.
export async function storeHeldPictures(html: string | null, owner: PictureOwner): Promise<{ html: string; failed: number } | null> {
  if (!html) return null;
  const waitingIds = [...held.keys()].filter((id) => html.includes(`data-file="${id}"`));
  if (!waitingIds.length) return null;
  let out = html;
  let failed = 0;
  for (const id of waitingIds) {
    try {
      const stored = await uploadPicture(held.get(id)!, owner);
      out = out.split(`data-file="${id}"`).join(`data-file="${stored}"`);
    } catch {
      failed += 1;
      out = out.replace(new RegExp(`<img[^>]*data-file="${id}"[^>]*>`, "g"), "");
    }
    held.delete(id);
  }
  return { html: out, failed };
}

// The pictures already stored that a text shows, in order.
export const picturesIn = (html: string | null) => [...new Set([...(html ?? "").matchAll(/data-file="([^"]+)"/g)].map((m) => m[1]).filter((id) => isPictureId(id) && !held.has(id)))];
export const withoutPictures = (html: string) => html.replace(/<img[^>]*data-file=[^>]*>/g, "");

// Copies another task's pictures and documents onto a new one (Clone), so each task keeps its own: gives back the
// text with its pictures' new ids, and the names of files that couldn't be copied. Those pictures are left out.
export async function copyTaskFiles(html: string | null, documents: string[], taskId: string): Promise<{ html: string | null; failed: string[] }> {
  const pictures = picturesIn(html);
  if (!pictures.length && !documents.length) return { html, failed: [] };
  const { data, error } = await supabase.functions.invoke("files", { body: { action: "copy", to_task: taskId, ids: [...pictures, ...documents] } });
  const { copies = {}, failed = [] } = error ? { failed: ["its pictures and files"] } : (data as { copies: Record<string, string>; failed: string[] });
  let out = html;
  for (const id of pictures) {
    out = copies[id] ? out!.split(`data-file="${id}"`).join(`data-file="${copies[id]}"`) : out!.replace(new RegExp(`<img[^>]*data-file="${id}"[^>]*>`, "g"), "");
  }
  return { html: out, failed };
}

// A social post's pictures: JPEG, PNG or WebP, sent as JPEG (what Instagram takes) with their shortest side at most
// 1920 pixels, so a wide or tall one still fills the frame once it's cropped. Kept in the order they're added.
export const SOCIAL_PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const SOCIAL_SIDE = 1920;

async function socialPicture(file: File): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name} couldn't be read. Export it as a JPEG and add it again.`);
  }
  const scale = Math.min(1, SOCIAL_SIDE / Math.min(bitmap.width, bitmap.height));
  if (scale === 1 && file.type === "image/jpeg" && file.size <= MAX_BYTES) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return file;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  return blob ? new File([blob], `${file.name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg" }) : file;
}

export async function uploadSocialPicture(file: File, postId: string): Promise<string> {
  if (!SOCIAL_PICTURE_TYPES.includes(file.type)) throw new Error(`${file.name} isn't a JPEG, PNG or WebP picture.`);
  const picture = await socialPicture(file);
  if (picture.size > MAX_BYTES) throw new Error(`${file.name} is too large: 10 MB at most.`);
  const form = new FormData();
  form.append("file", picture);
  form.append("social_post_id", postId);
  const { data, error } = await supabase.functions.invoke("files", { body: form });
  if (error) throw await failure(error);
  const id = (data as { id?: string }).id;
  if (!isPictureId(id)) throw new Error("The picture couldn't be stored.");
  links.set(id, { at: Date.now(), link: Promise.resolve(URL.createObjectURL(picture)) });
  return id;
}

// Copies a post's pictures onto another post, in order.
export async function copySocialPictures(fromPost: string, toPost: string) {
  const { error } = await supabase.functions.invoke("files", { body: { action: "copy", from_post: fromPost, to_post: toPost } });
  if (error) throw await failure(error);
}

// A link that saves the picture instead of opening it.
export async function downloadLink(id: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("files", { body: { action: "links", ids: [id], download: true } });
  if (error) throw await failure(error);
  const link = (data as { links: Record<string, string> }).links[id];
  if (!link) throw new Error("The picture is no longer there.");
  return link;
}
