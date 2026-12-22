import { jpegSize } from "../../supabase/functions/files/jpeg";

// The files function's own check of a profile photo's real size.
const jpeg = (w: number, h: number) =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0, 0, 0]);

describe("Reading a JPEG's size", () => {
  it("reads the width and height from the file", () => {
    expect(jpegSize(jpeg(1080, 1080))).toEqual({ width: 1080, height: 1080 });
    expect(jpegSize(jpeg(1920, 160))).toEqual({ width: 1920, height: 160 });
  });
  it("refuses anything that isn't a whole JPEG", () => {
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(jpegSize(jpeg(1080, 1080).slice(0, 12))).toBeNull();
    expect(jpegSize(new Uint8Array())).toBeNull();
  });
});
