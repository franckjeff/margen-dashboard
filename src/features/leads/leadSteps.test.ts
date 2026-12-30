import { leadSentence, leadSteps } from "./leadSteps";

const lead = (status: string) => leadSteps({ status, created_at: "2026-12-01T10:00:00Z" });

describe("A lead's steps", () => {
  it("go from New to Converted, and a new one waits to be contacted", () => {
    expect(lead("new")!.map((s) => s.state)).toEqual(["current", "later", "later", "later"]);
    expect(lead("new")![0]).toMatchObject({ note: "Not contacted yet", waits: true });
    expect(lead("qualified")!.map((s) => s.state)).toEqual(["done", "done", "current", "later"]);
    expect(lead("converted")!.every((s) => s.state === "done")).toBe(true);
    expect(lead("lost")).toBeNull();
  });

  it("read as sentences in its History", () => {
    expect(leadSentence({ action: "created", changes: {} })).toBe("added the lead");
    expect(leadSentence({ action: "updated", changes: { status: { from: "new", to: "contacted" } } })).toBe("marked it contacted");
    expect(leadSentence({ action: "updated", changes: { email: { from: null, to: "a@b.co" } } })).toBe("changed the lead");
  });
});
