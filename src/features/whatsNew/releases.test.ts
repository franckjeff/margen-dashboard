import pkg from "../../../package.json";
import { APP_VERSION, RELEASES } from "./releases";

const parts = (version: string) => version.split(".").map(Number);
const newer = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

describe("the release notes", () => {
  it("show the version package.json has", () => {
    expect(APP_VERSION).toBe(pkg.version);
  });

  it("list each version once, newest first, with a real date", () => {
    for (const r of RELEASES) {
      expect(r.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(new Date(r.date).getTime())).toBe(false);
    }
    for (let i = 1; i < RELEASES.length; i++) {
      expect(newer(RELEASES[i - 1].version, RELEASES[i].version)).toBe(true);
      expect(RELEASES[i - 1].date >= RELEASES[i].date).toBe(true);
    }
  });

  it("say something to someone in each version, with a title and a sentence for each note", () => {
    for (const r of RELEASES) {
      const notes = Object.values(r.notes).flat();
      expect(notes.length).toBeGreaterThan(0);
      for (const note of notes) {
        expect(note.title.trim()).not.toBe("");
        expect(note.text.trim()).toMatch(/[.!?]$/);
      }
    }
  });
});
