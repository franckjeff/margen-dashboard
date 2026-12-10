import { describe, expect, it } from "vitest";
import { likeNamed, nameKey } from "./duplicates";

const orgs = [
  { id: "1", name: "Lanikai Canoe Club" },
  { id: "2", name: "Hui Lanakila" },
  { id: "3", name: "Outrigger Canoe Club" },
  { id: "4", name: "Club de Montréal" },
];
const ids = (r: { same?: { id: string }; similar: { id: string }[] }) => ({ same: r.same?.id, similar: r.similar.map((o) => o.id) });

describe("nameKey", () => {
  it("ignores case, accents, spaces and punctuation", () => {
    expect(nameKey("Lanikai C.C.")).toBe(nameKey("lanikai  cc"));
    expect(nameKey("Club de Montréal")).toBe("clubdemontreal");
  });
});

describe("likeNamed", () => {
  it("finds the same name written differently", () => {
    expect(ids(likeNamed("LANIKAI canoe-club", orgs))).toEqual({ same: "1", similar: [] });
    expect(ids(likeNamed("club de montreal", orgs))).toEqual({ same: "4", similar: [] });
  });
  it("suggests names that contain it, share a distinctive word or differ by a typo", () => {
    expect(ids(likeNamed("LANIKAI", orgs))).toEqual({ same: undefined, similar: ["1"] });
    // A suggestion, not a refusal: a near name is worth showing even when it turns out to be another club.
    expect(ids(likeNamed("Lanikia Paddlers", orgs))).toEqual({ same: undefined, similar: ["1", "2"] });
    expect(ids(likeNamed("Lanakila", orgs))).toEqual({ same: undefined, similar: ["2"] });
  });
  it("doesn't match on common words like canoe or club", () => {
    expect(ids(likeNamed("Kailua Canoe Club", orgs))).toEqual({ same: undefined, similar: [] });
  });
  it("leaves out the organization being edited", () => {
    expect(ids(likeNamed("Lanikai Canoe Club", orgs, "1"))).toEqual({ same: undefined, similar: [] });
  });
});
