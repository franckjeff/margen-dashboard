import { MAX_ZOOM, cropSide, cutPhoto, moveCrop, readPhoto, startCrop, turnCrop, zoomCrop, type Crop, type Photo } from "./photoCrop";

const photo = (width: number, height: number): Photo => ({ image: {} as CanvasImageSource, width, height });
// The frame is inside the photo on all four sides.
const filled = (p: Photo, c: Crop) => {
  const half = cropSide(p, c) / 2;
  const [w, h] = c.turns % 2 ? [p.height, p.width] : [p.width, p.height];
  return c.x - half >= -1e-6 && c.y - half >= -1e-6 && c.x + half <= w + 1e-6 && c.y + half <= h + 1e-6;
};

describe("Fitting a photo to the square", () => {
  it.each([
    ["wide", 4000, 1500],
    ["tall", 1200, 3000],
    ["square", 2000, 2000],
    ["small", 500, 700],
  ])("starts a %s photo in the middle, filling the frame", (_, w, h) => {
    const p = photo(w, h);
    const c = startCrop(p);
    expect(cropSide(p, c)).toBe(Math.min(w, h));
    expect([c.x, c.y]).toEqual([w / 2, h / 2]);
    expect(filled(p, c)).toBe(true);
  });

  it("never leaves an empty edge, however it's moved, zoomed and turned", () => {
    for (const p of [photo(4000, 1500), photo(1200, 3000), photo(900, 900)]) {
      let c = startCrop(p);
      for (let i = 0; i < 200; i++) {
        if (i % 3 === 0) c = moveCrop(p, c, ((i * 7919) % 9000) - 4500, ((i * 104729) % 9000) - 4500);
        else if (i % 3 === 1) c = zoomCrop(p, c, ((i * 31) % 80) / 10 - 1);
        else c = turnCrop(p, c);
        expect(filled(p, c)).toBe(true);
      }
    }
  });

  it("keeps the zoom between filling the frame and the most allowed", () => {
    const p = photo(2000, 1000);
    expect(zoomCrop(p, startCrop(p), 0.2).zoom).toBe(1);
    expect(zoomCrop(p, startCrop(p), 50).zoom).toBe(MAX_ZOOM);
  });

  it("is back where it was after four quarter turns", () => {
    const p = photo(3000, 1200);
    const c = moveCrop(p, startCrop(p), 400, 0);
    expect(turnCrop(p, turnCrop(p, turnCrop(p, turnCrop(p, c))))).toEqual(c);
  });
});

describe("The saved photo", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([[4000, 1500], [1200, 3000], [2000, 2000], [500, 500]])("is 1080 x 1080 with a 160 x 160 copy, from %i x %i", async (w, h) => {
    const made: string[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      Object.fromEntries(["setTransform", "fillRect", "translate", "rotate", "scale", "drawImage"].map((f) => [f, () => {}])) as never,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, done, type) {
      made.push(`${this.width}x${this.height} ${type}`);
      done(new Blob(["x"], { type }));
    });
    const p = photo(w, h);
    const { full, small } = await cutPhoto(p, turnCrop(p, startCrop(p)));
    expect(made).toEqual(["1080x1080 image/jpeg", "160x160 image/jpeg"]);
    expect([full.type, small.type]).toEqual(["image/jpeg", "image/jpeg"]);
  });
});

describe("Reading a chosen photo", () => {
  const file = (name: string, type: string) => new File(["x"], name, { type });
  const opens = (width: number, height: number) => vi.stubGlobal("createImageBitmap", async () => ({ width, height, close: () => {} }));
  afterEach(() => vi.unstubAllGlobals());

  it("takes one of at least 500 pixels", async () => {
    opens(500, 800);
    await expect(readPhoto(file("a.png", "image/png"))).resolves.toMatchObject({ width: 500, height: 800 });
  });
  it("takes an AVIF photo, even when the computer doesn't say what it is", async () => {
    opens(900, 900);
    await expect(readPhoto(file("a.avif", "image/avif"))).resolves.toMatchObject({ width: 900 });
    await expect(readPhoto(file("a.AVIF", ""))).resolves.toMatchObject({ width: 900 });
    await expect(readPhoto(file("a.avif", "application/octet-stream"))).resolves.toMatchObject({ width: 900 });
  });
  it("refuses a smaller one, saying its size", async () => {
    opens(1200, 499);
    await expect(readPhoto(file("a.jpg", "image/jpeg"))).rejects.toThrow("too small (1200 × 499 pixels)");
  });
  it("refuses other files, and explains an iPhone photo that can't be read", async () => {
    vi.stubGlobal("createImageBitmap", async () => Promise.reject(new Error("no")));
    await expect(readPhoto(file("a.pdf", "application/pdf"))).rejects.toThrow("Only JPEG, PNG, WebP and AVIF");
    await expect(readPhoto(file("IMG_1.HEIC", ""))).rejects.toThrow("iPhone HEIC photo");
    await expect(readPhoto(file("a.jpg", "image/jpeg"))).rejects.toThrow("can't be read");
  });
  it("refuses one over 20 MB", async () => {
    const big = file("a.jpg", "image/jpeg");
    Object.defineProperty(big, "size", { value: 21 * 1024 * 1024 });
    await expect(readPhoto(big)).rejects.toThrow("20 MB at most");
  });
});
