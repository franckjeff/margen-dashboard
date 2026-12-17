import { describe, expect, it } from "vitest";
import { historyTitle, priceValue } from "./PriceHistory";

describe("price history", () => {
  it("says what changed, and on what", () => {
    expect(historyTitle({ kind: "tier", action: "updated", subject: "Short Sleeve, from 21 pieces" })).toBe("Price changed: Short Sleeve, from 21 pieces");
    expect(historyTitle({ kind: "style", action: "created", subject: "Vests · Group 1" })).toBe("Price group added: Vests · Group 1");
    expect(historyTitle({ kind: "item", action: "updated", subject: "Long Sleeve" })).toBe("Item's price group changed: Long Sleeve");
  });

  it("shows prices as money, ranges as pieces, and nothing as None", () => {
    expect(priceValue("unit_price", 28)).toBe("$28.00");
    expect(priceValue("min_quantity", 21)).toBe("21 pieces");
    expect(priceValue("style", null)).toBe("None");
    expect(priceValue("label", "Hi-Vis")).toBe("Hi-Vis");
  });
});
