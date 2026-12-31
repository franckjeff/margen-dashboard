import reef from "../../assets/home-hero-reef.jpg";
import customsLogo from "../../assets/margen-customs-logo.png";
import { itemPictures } from "../../lib/pictures";
import type { Picture } from "../../lib/styledWorkbook";
import type { TemplatePictures } from "./brandedTemplate";

// The pictures in the order template: the reef photo, the Customs logo in white, and the items' front images, cut to
// what they show and made small. One that can't be read is left out: the template works without it.

const BANNER_WIDTH = 1500;
const DRAWING_SIDE = 300;

function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser can't draw pictures.");
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

async function pictureOf(key: string, canvas: HTMLCanvasElement, type: "png" | "jpeg"): Promise<Picture> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, `image/${type}`, 0.84));
  if (!blob) throw new Error("The picture couldn't be written.");
  return { key, type, data: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

const bitmapOf = async (address: string) => createImageBitmap(await (await fetch(address)).blob());

async function banner() {
  const photo = await bitmapOf(reef);
  const { canvas, context } = canvasOf(BANNER_WIDTH, (BANNER_WIDTH * photo.height) / photo.width);
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return pictureOf("banner", canvas, "jpeg");
}

// The part of a picture that isn't see-through or white: [left, top, width, height].
export function drawnPart(pixels: Uint8ClampedArray, width: number, height: number): [number, number, number, number] {
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (pixels[i + 3] < 8 || (pixels[i] > 247 && pixels[i + 1] > 247 && pixels[i + 2] > 247)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return right < 0 ? [0, 0, width, height] : [left, top, right - left + 1, bottom - top + 1];
}

function cut(bitmap: ImageBitmap, side: number) {
  // Looked at small, which is plenty to find its edges.
  const scale = Math.min(1, 400 / Math.max(bitmap.width, bitmap.height));
  const look = canvasOf(bitmap.width * scale, bitmap.height * scale);
  look.context.drawImage(bitmap, 0, 0, look.canvas.width, look.canvas.height);
  const { width, height } = look.canvas;
  const [x, y, w, h] = drawnPart(look.context.getImageData(0, 0, width, height).data, width, height).map((n) => n / scale);
  const fit = Math.min(1, side / Math.max(w, h));
  const out = canvasOf(w * fit, h * fit);
  out.context.drawImage(bitmap, x, y, w, h, 0, 0, out.canvas.width, out.canvas.height);
  return out;
}

async function whiteLogo() {
  const { canvas, context } = cut(await bitmapOf(customsLogo), 700);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return pictureOf("logo", canvas, "png");
}

export async function templatePictures(imageIds: string[]): Promise<TemplatePictures> {
  const quiet = <T,>(work: Promise<T>) => work.catch(() => undefined);
  const [photo, logo, files] = await Promise.all([quiet(banner()), quiet(whiteLogo()), itemPictures(imageIds).catch(() => ({}) as Record<string, Blob>)]);
  const items: Record<string, Picture> = {};
  await Promise.all(
    Object.entries(files).map(async ([id, file]) => {
      const picture = await quiet(createImageBitmap(file).then((bitmap) => pictureOf(id, cut(bitmap, DRAWING_SIDE).canvas, "png")));
      if (picture) items[id] = picture;
    }),
  );
  return { banner: photo, logo, items };
}
