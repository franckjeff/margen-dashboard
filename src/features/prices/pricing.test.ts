import { formatMoney, quote, tierFor, tierRange, type PriceList, type PriceTier } from "./pricing";

// The December 2026 price table, for two styles.
const tier = (price_group_id: string, min_quantity: number, unit_price: number): PriceTier => ({ id: `${price_group_id}${min_quantity}`, price_group_id, min_quantity, unit_price });
const prices: PriceList = {
  groups: [
    { id: "tank", name: "Tank, Sleeveless & Racerback", min_quantity: 11, position: 1 },
    { id: "hoodie", name: "Hoodie", min_quantity: 11, position: 4 },
  ],
  tiers: [tier("tank", 11, 30), tier("tank", 21, 27), tier("tank", 51, 26), tier("tank", 101, 25), tier("hoodie", 11, 42), tier("hoodie", 21, 39), tier("hoodie", 51, 38), tier("hoodie", 101, 37)],
  extras: [
    { code: "hi_vis", label: "Hi-Vis colour (Fluro)", unit_price: 2, per_order: false },
    { code: "heavyweight", label: "Heavyweight fabric", unit_price: 3, per_order: false },
    { code: "name_print", label: "Personalized name print", unit_price: 5, per_order: false },
  ],
};
const styleOf = (itemId: string) => ({ "mens-tank": "tank", racerback: "tank", hoodie: "hoodie" })[itemId] ?? null;
const none = { hi_vis: false, heavyweight: false };

describe("tierFor", () => {
  it("picks the highest tier the order reaches, and the first one below it", () => {
    expect(tierFor(prices.tiers, "tank", 20)?.unit_price).toBe(30);
    expect(tierFor(prices.tiers, "tank", 21)?.unit_price).toBe(27);
    expect(tierFor(prices.tiers, "tank", 100)?.unit_price).toBe(26);
    expect(tierFor(prices.tiers, "tank", 500)?.unit_price).toBe(25);
    expect(tierFor(prices.tiers, "tank", 3)?.unit_price).toBe(30);
    expect(tierFor(prices.tiers, "nothing", 30)).toBeNull();
  });

  it("names each tier's range", () => {
    expect(prices.tiers.filter((t) => t.price_group_id === "tank").map((t) => tierRange(prices.tiers, t))).toEqual([
      "11–20 pieces",
      "21–50 pieces",
      "51–100 pieces",
      "101+ pieces",
    ]);
  });
});

describe("quote", () => {
  it("prices every style at the tier of the whole order's quantity", () => {
    // 15 tanks and 15 hoodies: 30 pieces, so the 21-50 tier for both.
    const q = quote(
      [
        { item_id: "mens-tank", quantity: 10, custom_name: null },
        { item_id: "racerback", quantity: 5, custom_name: null },
        { item_id: "hoodie", quantity: 15, custom_name: null },
      ],
      styleOf,
      prices,
      none,
    );
    expect(q.pieces).toBe(30);
    expect(q.styles.map((s) => [s.group.name, s.pieces, s.tier_from, s.unit_price, s.total, s.below_minimum])).toEqual([
      ["Tank, Sleeveless & Racerback", 15, 21, 27, 405, false],
      ["Hoodie", 15, 21, 39, 585, false],
    ]);
    expect(q.total).toBe(990);
  });

  it("adds Hi-Vis and Heavyweight to every piece, and the name print to named ones", () => {
    const q = quote(
      [
        { item_id: "mens-tank", quantity: 10, custom_name: null },
        { item_id: "mens-tank", quantity: 2, custom_name: "KEALOHA" },
      ],
      styleOf,
      prices,
      { hi_vis: true, heavyweight: true },
    );
    expect(q.extras.map((e) => [e.code, e.pieces, e.total])).toEqual([
      ["hi_vis", 12, 24],
      ["heavyweight", 12, 36],
      ["name_print", 2, 10],
    ]);
    // 12 tanks at 30, plus extras.
    expect(q.total).toBe(360 + 24 + 36 + 10);
  });

  it("flags a style under its minimum, and can't total items without a style", () => {
    const q = quote(
      [
        { item_id: "mens-tank", quantity: 20, custom_name: null },
        { item_id: "hoodie", quantity: 4, custom_name: null },
      ],
      styleOf,
      prices,
      none,
    );
    expect(q.styles.find((s) => s.group.id === "hoodie")?.below_minimum).toBe(true);
    expect(q.total).toBe(20 * 27 + 4 * 39);
    const unknown = quote([{ item_id: "cap", quantity: 12, custom_name: null }], styleOf, prices, none);
    expect(unknown.unpriced_pieces).toBe(12);
    expect(unknown.total).toBeNull();
  });

  it("leaves the design out: only an admin adds it, on the order", () => {
    const withDesign: PriceList = { ...prices, extras: [{ code: "design", label: "Design", unit_price: 200, per_order: true }, ...prices.extras] };
    const q = quote([{ item_id: "mens-tank", quantity: 14, custom_name: "ANA" }], styleOf, withDesign, none);
    expect(q.extras.map((e) => [e.code, e.pieces, e.total])).toEqual([["name_print", 14, 70]]);
    expect(q.total).toBe(14 * 30 + 70);
  });

  it("shows dollars", () => {
    expect(formatMoney(1234.5)).toBe("$1,234.50");
  });
});
