import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { matching, NoteBody, stillTagged, tagBeforeCursor } from "./mentions";

const people = [
  { id: "1", name: "Candace Tetard", role: "admin" },
  { id: "2", name: "Alex Hunter", role: "marketing" },
  { id: "3", name: "Sam Draw", role: "designer" },
];

describe("@ mentions", () => {
  it("spots a tag being typed, at the start or after a space", () => {
    expect(tagBeforeCursor("Hi @Can", 7)).toEqual({ start: 3, query: "Can" });
    expect(tagBeforeCursor("@", 1)).toEqual({ start: 0, query: "" });
    expect(tagBeforeCursor("mail me@home", 12)).toBeNull();
    expect(tagBeforeCursor("Hi there", 8)).toBeNull();
  });

  it("matches any word of a name", () => {
    expect(matching(people, "hun").map((p) => p.id)).toEqual(["2"]);
    expect(matching(people, "").length).toBe(3);
    expect(matching(people, "zz")).toEqual([]);
  });

  it("keeps only the people still tagged when the note is saved", () => {
    const picked = new Map([["Candace Tetard", "1"], ["Alex Hunter", "2"]]);
    expect(stillTagged("Thanks @Candace Tetard!", picked)).toEqual(["1"]);
  });

  it("highlights the people a note tags", () => {
    render(<NoteBody note={{ body: "Over to @Alex Hunter now", mentions: [{ user_id: "2", mentioned_name: "Alex Hunter" }] }} />);
    expect(screen.getByText("@Alex Hunter").tagName).toBe("MARK");
  });
});
