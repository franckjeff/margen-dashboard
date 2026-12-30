import { taskSentences } from "./taskSentences";
import { taskSteps } from "./taskSteps";

const plain = { status: "todo", created_at: "2026-12-15T10:00:00Z", completed_at: null, design: null };
const design = { designer_id: "d", designer_name: "Rich", location_id: "l", folder_id: "f", path: "D", state: null as string | null, reviewer_id: "me", reviewer_name: "Me" };
const review = (extra: object) => ({ id: "r1", version_name: "V1", status: "in_review", sent_at: "2026-12-30T10:00:00Z", decided_at: null, decided_by_name: null, ...extra }) as never;
const states = (steps: ReturnType<typeof taskSteps>) => steps.map((s) => `${s.label}: ${s.state}`);
const me = { assignee: "you", decides: true };

describe("an everyday task's steps", () => {
  it("follow its status", () => {
    expect(states(taskSteps(plain, me))).toEqual(["To do: current", "In progress: later", "Done: later"]);
    expect(taskSteps({ ...plain, status: "in_progress" }, me)[1].note).toBe("With you");
    expect(states(taskSteps({ ...plain, status: "done", completed_at: "2026-12-30T10:00:00Z" }, me))).toEqual(["To do: done", "In progress: done", "Done: done"]);
  });
  it("say when nobody has it", () => {
    expect(taskSteps(plain, { assignee: null, decides: false })[0]).toMatchObject({ note: "Nobody has it yet", waits: true });
  });
});

describe("a design task's steps", () => {
  const at = (state: string | null, about: object = {}, task: object = {}) => taskSteps({ ...plain, design: { ...design, state }, ...task }, { ...me, sends: [], ...about });
  it("start with the Designer, who needs a folder", () => {
    expect(states(at(null))).toEqual(["Given to Rich: done", "Designing: current", "In review: later", "Approved: later", "Sent to an order: later"]);
    expect(at(null, {}, { design: { ...design, folder_id: null } })[1].note).toBe("Needs a folder");
  });
  it("say what's to review, and how often changes were asked for", () => {
    const steps = at("in_review", { reviews: [review({}), review({ id: "r0", status: "changes_requested" })] });
    expect(steps[1].note).toBe("Changes asked once");
    expect(steps[2]).toMatchObject({ state: "current", waits: true });
    expect(steps[2].note).toMatch(/^V1 to review, sent /);
    expect(at("in_review", { reviews: [review({})], decides: false, assignee: "Franck" })[2].note).toMatch(/^V1 with Franck, sent /);
  });
  it("go back to designing when changes are asked for", () => {
    expect(at("changes_requested", { reviews: [review({ status: "changes_requested" })] })[1]).toMatchObject({ state: "current", note: "Changes asked for on V1", waits: true });
  });
  it("end with its order, or without that step", () => {
    const approved = { reviews: [review({ status: "approved", decided_by_name: "Sam" })] };
    const last = (about: object) => at("approved", { ...approved, ...about }, { status: "done" }).at(-1)!;
    expect(last({})).toMatchObject({ label: "Sent to an order", state: "current", note: "Not sent yet" });
    expect(last({ sends: [{ review_id: "r1", order_name: "2027_1_X" }] })).toMatchObject({ state: "done", note: "2027_1_X" });
    expect(last({ sends: [{ review_id: "r1", order_name: null }] }).label).toBe("Approved");
    // Only admins can see where it went.
    expect(last({ sends: null }).label).toBe("Approved");
  });
  it("say when one was closed without an approved design", () => {
    expect(at(null, {}, { status: "done" }).at(-1)).toMatchObject({ label: "Closed", state: "done", note: "Without an approved design" });
  });
});

it("says a task's changes as sentences", () => {
  const says = (changes: object) => taskSentences({ action: "updated", changes: changes as never });
  expect(says({ design: { to: "V1 sent for review to Franck Tetard" } })).toBe("sent V1 for review to Franck Tetard");
  expect(says({ design: { to: "V1 sent to order 2027_1_HATS (2 files)" } })).toBe("sent V1 to order 2027_1_HATS (2 files)");
  expect(says({ design: { to: "Folder V3 deleted, with 2 files" } })).toBe("deleted the folder V3, with 2 files");
  expect(says({ design: { to: "HAT_ V1.ai added to V1" } })).toBe("added HAT_ V1.ai to V1");
  expect(says({ design: { to: "Something new happened" } })).toBe("changed the design: Something new happened");
  expect(says({ status: { from: "todo", to: "in_progress" }, assignee: { from: null, to: "Candace" } })).toBe("gave it to Candace and started it");
  expect(says({ status: { from: "done", to: "todo" } })).toBe("reopened it as To do");
  expect(says({ due_date: { from: null, to: "2027-01-01" } })).toBe("changed the task");
});
