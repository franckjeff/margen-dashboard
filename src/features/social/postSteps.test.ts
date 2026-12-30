import type { SocialPost } from "../../data/queries";
import { postSentence, postSteps } from "./postSteps";

const post = (status: string) => ({ status, type: "post", files: [{}], posted_at: status === "posted" ? "2027-01-08T10:00:00Z" : null }) as unknown as SocialPost;
const states = (status: string) => postSteps(post(status), { decides: true })?.map((s) => s.state);

describe("a post's steps", () => {
  it("follow its status", () => {
    expect(states("draft")).toEqual(["current", "later", "later", "later", "later"]);
    expect(states("pending")).toEqual(["done", "current", "later", "later", "later"]);
    expect(states("scheduled")).toEqual(["done", "done", "done", "current", "later"]);
    expect(states("posted")).toEqual(["done", "done", "done", "done", "done"]);
    expect(states("not_selected")).toBeUndefined();
  });

  it("say who it waits for", () => {
    expect(postSteps(post("pending"), { decides: true })![1]).toMatchObject({ note: "Waiting for you", waits: true });
    expect(postSteps(post("pending"), { decides: false })![1].note).toBe("Waiting for an admin");
    expect(postSteps(post("changes_requested"), { decides: false })![0]).toMatchObject({ state: "current", waits: true });
  });

  it("tells its history as sentences", () => {
    const moved = (from: string, to: string) => postSentence({ action: "updated", changes: { status: { from, to } } });
    expect(moved("draft", "pending")).toBe("submitted it for approval");
    expect(moved("scheduled", "approved")).toBe("took it off the schedule");
    expect(moved("pending", "approved")).toBe("approved it");
    expect(postSentence({ action: "updated", changes: { caption: {} } })).toBe("changed the post");
  });
});
