import { fit, fitText, frameOf, hongKongToday, inDays, leading, monthLater, notReady, ratiosFor, textCounts, textProblem } from "./social";

describe("frames", () => {
  it("has Instagram's sizes", () => {
    expect(frameOf("4:5")).toMatchObject({ width: 1080, height: 1350 });
    expect(frameOf("1:1")).toMatchObject({ width: 1080, height: 1080 });
    expect(frameOf("1.91:1")).toMatchObject({ width: 1080, height: 566 });
    expect(frameOf("9:16")).toMatchObject({ width: 1080, height: 1920 });
  });
  it("Original follows the first picture, as far as Instagram does", () => {
    expect(frameOf("original", { width: 1500, height: 1000 })).toEqual({ width: 1080, height: 720, outside: false });
    expect(frameOf("original", { width: 1000, height: 3000 })).toEqual({ width: 1080, height: 1350, outside: true });
    expect(frameOf("original", { width: 3000, height: 1000 })).toEqual({ width: 1080, height: 566, outside: true });
  });
  it("only offers 9:16 for Reels and Stories", () => {
    expect(ratiosFor("reel")).toEqual(["9:16"]);
    expect(ratiosFor("story")).toEqual(["9:16"]);
    expect(ratiosFor("carousel")).not.toContain("9:16");
  });
  it("says what is trimmed, and when a picture is too small", () => {
    const frame = frameOf("4:5");
    expect(fit({ width: 2160, height: 2700 }, frame)).toEqual({ trim: 0, from: "top and bottom", small: false });
    expect(fitText(fit({ width: 2400, height: 1600 }, frame))).toBe("Trims 47% from the sides");
    expect(fitText(fit({ width: 1080, height: 2700 }, frame))).toBe("Trims 50% from the top and bottom");
    // Wide enough as it is, but not once its sides are cut.
    expect(fit({ width: 1600, height: 900 }, frame).small).toBe(true);
    expect(fit({ width: 600, height: 750 }, frame).small).toBe(true);
  });
});

describe("text", () => {
  it("counts the caption, hashtags and tags together", () => {
    expect(textCounts({ caption: "Hi 🌊", hashtags: "#a #b", mentions: "@margen" })).toEqual({ characters: 4 + 2 + 5 + 2 + 7, hashtags: 2, tags: 1 });
  });
  it("stops at Instagram's limits, not before", () => {
    expect(textProblem({ caption: "x".repeat(2200) })).toBeNull();
    expect(textProblem({ caption: "x".repeat(2201) })).toMatch(/1 characters too many/);
    expect(textProblem({ hashtags: "#a ".repeat(30) })).toBeNull();
    expect(textProblem({ hashtags: "#a ".repeat(31) })).toMatch(/31 hashtags/);
    expect(textProblem({ mentions: "@a ".repeat(21) })).toMatch(/21 accounts/);
  });
});

describe("Hong Kong days", () => {
  it("is already tomorrow in Hong Kong when it's still morning in Hawaii", () => {
    // 6:30 on January 7 in Honolulu, 0:30 on January 8 in Hong Kong.
    expect(hongKongToday(new Date("2027-01-07T16:30:00Z"))).toBe("2027-01-08");
    expect(hongKongToday(new Date("2027-01-07T15:59:00Z"))).toBe("2027-01-07");
  });
  it("counts days across a year's end", () => {
    expect(inDays("2027-01-01", "2026-12-23")).toBe("in 9 days");
    expect(inDays("2027-01-01", "2026-12-31")).toBe("tomorrow");
    expect(inDays("2026-12-30", "2027-01-01")).toBe("2 days ago");
  });
  it("moves through months of any year", () => {
    expect(monthLater("2026-12", 1)).toBe("2027-01");
    expect(monthLater("2027-01", -1)).toBe("2026-12");
  });
});

it("says what a post still needs", () => {
  expect(notReady({ type: "post", files: [] })).toMatch(/Add a picture/);
  expect(notReady({ type: "post", files: [1] })).toBeNull();
  expect(notReady({ type: "post", files: [1, 2] })).toMatch(/Carousel/);
  expect(notReady({ type: "carousel", files: [1] })).toMatch(/at least 2/);
  expect(notReady({ type: "reel", files: [1] })).toMatch(/video/);
});

it("shows the winner for a slot, or else option A", () => {
  expect(leading([{ status: "not_selected", o: "A" }, { status: "approved", o: "B" }])).toMatchObject({ o: "B" });
  expect(leading([{ status: "draft", o: "A" }, { status: "draft", o: "B" }])).toMatchObject({ o: "A" });
});
