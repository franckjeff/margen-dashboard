import { describe, expect, it } from "vitest";
import { parsePercent, parseShipping } from "./OrderPrice";
import { priceIsStale, savedQuote, withDesignFee, type SavedQuote } from "./pricing";

const saved: SavedQuote = { pieces: 30, styles: [], extras: [], unpriced_pieces: 0, total: 990, options: { hi_vis: false, heavyweight: false } };

describe("saved prices", () => {
  it("reads a quote saved by the database, and nothing else", () => {
    expect(savedQuote(saved)).toBe(saved);
    expect(savedQuote(null)).toBeNull();
    expect(savedQuote({ total: 3 })).toBeNull();
  });

  it("is out of date once the pieces or options change", () => {
    expect(priceIsStale(saved, { pieces: 30, hi_vis: false, heavyweight: false })).toBe(false);
    expect(priceIsStale(saved, { pieces: 31, hi_vis: false, heavyweight: false })).toBe(true);
    expect(priceIsStale(saved, { pieces: 30, hi_vis: true, heavyweight: false })).toBe(true);
  });

  it("takes a shipping cost in dollars, empty as not known, and refuses anything else", () => {
    expect(parseShipping("85.5")).toBe(85.5);
    expect(parseShipping("$120")).toBe(120);
    expect(parseShipping(" ")).toBeNull();
    expect(parseShipping("12.345")).toBeUndefined();
    expect(parseShipping("-3")).toBeUndefined();
    expect(parseShipping("abc")).toBeUndefined();
  });

  it("takes a discount percentage above 0, up to 100", () => {
    expect(parsePercent("10")).toBe(10);
    expect(parsePercent("12.5%")).toBe(12.5);
    expect(parsePercent("100")).toBe(100);
    expect(parsePercent("0")).toBeUndefined();
    expect(parsePercent("101")).toBeUndefined();
    expect(parsePercent("ten")).toBeUndefined();
  });

  it("takes an amount in Hong Kong dollars too", () => {
    expect(parseShipping("HK$300")).toBe(300);
  });

  it("shows a typed design fee in the price and total before it's saved", () => {
    const designed: SavedQuote = {
      ...saved,
      total: 555,
      extras: [
        { code: "name_print", label: "Name", pieces: 7, unit_price: 5, total: 35 },
        { code: "design", label: "Design", pieces: 1, unit_price: 100, total: 100, per_order: true },
      ],
    };
    const typed = withDesignFee(designed, 120);
    expect(typed.total).toBe(575);
    expect(typed.extras.find((e) => e.code === "design")?.total).toBe(120);
    expect(withDesignFee(saved, 120)).toBe(saved);
  });
});
