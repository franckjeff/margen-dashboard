// Cutting a photo to a fixed square (an athlete's profile photo). The person moves, zooms and turns the photo behind
// a square frame; what's inside the frame becomes a 1080 x 1080 JPEG, and a 160 x 160 copy for lists. All the
// positions are in the photo's own pixels, after turning.

export const PHOTO_SIDE = 1080;
export const SMALL_SIDE = 160;
export const MIN_SIDE = 500; // The shortest side a chosen photo may have.
export const MAX_ZOOM = 4;
const MAX_BYTES = 20 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

export type Photo = { image: CanvasImageSource; width: number; height: number };
// turns: quarter turns clockwise. zoom: 1 fills the frame. x, y: the middle of the frame.
export type Crop = { turns: number; zoom: number; x: number; y: number };

const between = (n: number, least: number, most: number) => Math.min(Math.max(n, least), most);
const turned = ({ width, height }: Photo, turns: number) => (turns % 2 ? { width: height, height: width } : { width, height });

// The side of the square inside the frame.
export function cropSide(photo: Photo, crop: Crop) {
  return Math.min(photo.width, photo.height) / crop.zoom;
}
// Keeps the frame inside the photo, so there's never an empty edge.
function inside(photo: Photo, crop: Crop): Crop {
  const zoom = between(crop.zoom, 1, MAX_ZOOM);
  const half = cropSide(photo, { ...crop, zoom }) / 2;
  const { width, height } = turned(photo, crop.turns);
  return { ...crop, zoom, x: between(crop.x, half, width - half), y: between(crop.y, half, height - half) };
}
export const startCrop = (photo: Photo): Crop => ({ turns: 0, zoom: 1, x: photo.width / 2, y: photo.height / 2 });
export const moveCrop = (photo: Photo, crop: Crop, dx: number, dy: number) => inside(photo, { ...crop, x: crop.x + dx, y: crop.y + dy });
export const zoomCrop = (photo: Photo, crop: Crop, zoom: number) => inside(photo, { ...crop, zoom });
// A quarter turn clockwise, around the middle of the frame.
export const turnCrop = (photo: Photo, crop: Crop) =>
  inside(photo, { ...crop, turns: (crop.turns + 1) % 4, x: turned(photo, crop.turns).height - crop.y, y: crop.x });

// Draws what's in the frame on a square canvas. margin: how much of the canvas, on each side, shows the photo around
// the frame (0 for the saved photo).
export function drawCrop(canvas: HTMLCanvasElement, photo: Photo, crop: Crop, margin = 0) {
  const context = canvas.getContext("2d");
  if (!context) return false;
  const edge = canvas.width * margin;
  const scale = (canvas.width - 2 * edge) / cropSide(photo, crop);
  const { width, height } = turned(photo, crop.turns);
  context.setTransform(1, 0, 0, 1, 0, 0);
  // Transparent parts become white, not black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  // The turned photo's middle, then the photo around it.
  context.translate(canvas.width / 2 + (width / 2 - crop.x) * scale, canvas.height / 2 + (height / 2 - crop.y) * scale);
  context.rotate((crop.turns * Math.PI) / 2);
  context.scale(scale, scale);
  context.drawImage(photo.image, -photo.width / 2, -photo.height / 2, photo.width, photo.height);
  return true;
}

async function jpeg(canvas: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  if (!blob || blob.type !== "image/jpeg") throw new Error("Your browser couldn't make the photo. Try another browser.");
  return new File([blob], name, { type: "image/jpeg" });
}

// The two files to save. They're drawn afresh, so nothing hidden in the original (such as where it was taken) is kept.
export async function cutPhoto(photo: Photo, crop: Crop) {
  const make = (side: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    if (!drawCrop(canvas, photo, crop)) throw new Error("Your browser couldn't make the photo. Try another browser.");
    return canvas;
  };
  const [full, small] = await Promise.all([jpeg(make(PHOTO_SIDE), "photo.jpg"), jpeg(make(SMALL_SIDE), "photo-small.jpg")]);
  return { full, small };
}

// Reads a chosen file, the right way up, or says in plain words why it can't be used.
export async function readPhoto(file: File): Promise<Photo & { image: ImageBitmap }> {
  // iPhones' own format: some browsers read it (Safari), most don't.
  const heic = /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);
  // Some computers don't know what an .avif file is, and give it no type or a general one.
  const avif = /\.avif$/i.test(file.name);
  if (!heic && !avif && !PHOTO_TYPES.includes(file.type)) throw new Error("Only JPEG, PNG, WebP and AVIF photos can be added.");
  if (file.size > MAX_BYTES) throw new Error("This photo is too large: 20 MB at most.");
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error(
      heic
        ? "This is an iPhone HEIC photo, which can't be read here. Add it from your iPhone instead, or save it as a JPEG first."
        : "This photo can't be read. It may be damaged: try another one.",
    );
  }
  if (Math.min(image.width, image.height) < MIN_SIDE) {
    const size = `${image.width} × ${image.height}`;
    image.close();
    throw new Error(`This photo is too small (${size} pixels). Choose one of at least ${MIN_SIDE} × ${MIN_SIDE}.`);
  }
  return { image, width: image.width, height: image.height };
}
