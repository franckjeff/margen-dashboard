import { bugSentence, bugSteps } from "./bugSteps";

const bug = (over: object) => ({ kind: "bug", status: "new", created_at: "2026-12-01T10:00:00Z", closed_at: null, fixed_in: null, reporter_name: "Ann", ...over }) as Parameters<typeof bugSteps>[0];
const admin = { mine: false, admin: true };

describe("A report's steps", () => {
  it("say whose turn it is", () => {
    expect(bugSteps(bug({}), admin)[1]).toMatchObject({ label: "With MARGEN", note: "To look at", waits: true });
    expect(bugSteps(bug({}), { mine: true, admin: false })[1]).toMatchObject({ note: "We're looking at it", waits: false });
    expect(bugSteps(bug({ status: "waiting" }), admin)[1]).toMatchObject({ label: "Waiting for an answer", note: "From Ann", waits: false });
    expect(bugSteps(bug({ status: "waiting" }), { mine: true, admin: false })[1]).toMatchObject({ waits: true });
  });

  it("end as Fixed, Done or Closed", () => {
    const end = (over: object) => bugSteps(bug(over), admin)[2];
    expect(end({ status: "fixed", closed_at: "2026-12-02T10:00:00Z", fixed_in: "1.2.0" })).toMatchObject({ label: "Fixed", state: "done", note: expect.stringMatching(/in version 1\.2\.0$/) });
    expect(end({ kind: "feature", status: "fixed" }).label).toBe("Done");
    expect(end({ status: "closed" }).label).toBe("Closed");
  });

  it("read as sentences in its History", () => {
    const say = (from: string, to: string, suggestion = false) => bugSentence(suggestion)({ action: "updated", changes: { status: { from, to } } });
    expect(say("new", "waiting")).toBe("asked a question");
    expect(say("new", "fixed")).toBe("marked it fixed");
    expect(say("new", "fixed", true)).toBe("marked it done");
    expect(say("fixed", "new")).toBe("reopened it");
  });
});
