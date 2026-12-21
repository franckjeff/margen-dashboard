import { addonsText, formatMoney, groupLabel, quote, takesNames, tierFor, tierRange, type PriceList, type PriceTier } from "./pricing";

// The December 2026 price table, for two styles.
const tier = (price_group_id: string, min_quantity: number, unit_price: number): PriceTier => ({ id: `${price_group_id}${min_quantity}`, price_group_id, min_quantity, unit_price });
const prices: PriceList = {
  styleTiers: [],
  styles: [
    { id: "racer", name: "Racer Jerseys", position: 1, min_quantity: 11, sizes: [] },
    { id: "warm", name: "Warm layers", position: 2, min_quantity: 11, sizes: [] },
  ],
  groups: [
    { id: "tank", name: "Racer Jerseys · Group 1", label: "Racer Jerseys: Tank, Racerback", min_quantity: 11, position: 1001, style_id: "racer", number: 1 },
    { id: "short", name: "Racer Jerseys · Group 2", label: "Racer Jerseys: Short Sleeve", min_quantity: 11, position: 1002, style_id: "racer", number: 2 },
    { id: "hoodie", name: "Warm layers · Group 1", label: "Warm layers: Hoodie", min_quantity: 11, position: 2001, style_id: "warm", number: 1 },
  ],
  items: [],
  tiers: [tier("tank", 11, 30), tier("tank", 21, 27), tier("tank", 51, 26), tier("tank", 101, 25), tier("hoodie", 11, 42), tier("hoodie", 21, 39), tier("hoodie", 51, 38), tier("hoodie", 101, 37), tier("short", 11, 31)],
  extras: [],
  // Racer Jerseys' add-ons, and one for Warm layers charged once per order.
  addons: [
    { id: "hi_vis", style_id: "racer", label: "Hi-Vis color (Fluro)", unit_price: 2, charge: "piece", position: 1 },
    { id: "heavyweight", style_id: "racer", label: "Heavyweight fabric", unit_price: 3, charge: "piece", position: 2 },
    { id: "name_print", style_id: "racer", label: "Personalized name print", unit_price: 5, charge: "named", position: 3 },
    { id: "patch", style_id: "warm", label: "Rubber patch", unit_price: 40, charge: "order", position: 1 },
  ],
};
const styleOf = (itemId: string) => ({ "mens-tank": "tank", racerback: "tank", hoodie: "hoodie", "mens-ss": "short" })[itemId] ?? null;
const none = { addon_ids: [] };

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
    expect([11, 21, 51, 101].map((start) => tierRange([101, 11, 51, 21], start))).toEqual([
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
      ["Racer Jerseys: Tank, Racerback", 15, 21, 27, 405, false],
      ["Warm layers: Hoodie", 15, 21, 39, 585, false],
    ]);
    expect(q.total).toBe(990);
  });

  it("adds a ticked add-on to every piece of its style, and the name print to its named pieces", () => {
    const q = quote(
      [
        { item_id: "mens-tank", quantity: 10, custom_name: null },
        { item_id: "mens-tank", quantity: 2, custom_name: "KEALOHA" },
      ],
      styleOf,
      prices,
      { addon_ids: ["hi_vis", "heavyweight"] },
    );
    expect(q.extras.map((e) => [e.code, e.style, e.pieces, e.total])).toEqual([
      ["hi_vis", "Racer Jerseys", 12, 24],
      ["heavyweight", "Racer Jerseys", 12, 36],
      ["name_print", "Racer Jerseys", 2, 10],
    ]);
    // 12 tanks at 30, plus add-ons.
    expect(q.total).toBe(360 + 24 + 36 + 10);
  });

  it("charges a style's add-ons on that style's pieces only, and a per-order one once", () => {
    // 12 tanks and 10 hoodies, 2 of them named: Hi-Vis on the tanks only, the patch once, no name print on hoodies.
    const lines = [
      { item_id: "mens-tank", quantity: 12, custom_name: null },
      { item_id: "hoodie", quantity: 8, custom_name: null },
      { item_id: "hoodie", quantity: 2, custom_name: "ANA" },
    ];
    const q = quote(lines, styleOf, prices, { addon_ids: ["hi_vis", "patch"] });
    expect(q.extras.map((e) => [e.code, e.pieces, e.total, e.per_order])).toEqual([
      ["hi_vis", 12, 24, false],
      ["patch", 1, 40, true],
    ]);
    // A Warm layers add-on ticked on an order with no Warm layers isn't charged.
    expect(quote([lines[0]], styleOf, prices, { addon_ids: ["patch"] }).extras).toEqual([]);
  });

  it("names the ticked add-ons with their style", () => {
    const names = prices.addons.map((a) => ({ ...a, style: a.style_id === "racer" ? "Racer Jerseys" : "Warm layers" }));
    expect(addonsText(["patch", "hi_vis"], names)).toBe("Racer Jerseys: Hi-Vis color (Fluro), Warm layers: Rubber patch");
    expect(addonsText([], names)).toBe("None");
    expect(addonsText(null, names)).toBe("None");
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

  it("checks the minimum on the whole style, all its groups together", () => {
    const q = quote(
      [
        { item_id: "mens-tank", quantity: 6, custom_name: null },
        { item_id: "mens-ss", quantity: 6, custom_name: null },
      ],
      styleOf,
      prices,
      none,
    );
    expect(q.styles.map((s) => [s.group.name, s.below_minimum])).toEqual([
      ["Racer Jerseys: Tank, Racerback", false],
      ["Racer Jerseys: Short Sleeve", false],
    ]);
    const few = quote([{ item_id: "mens-tank", quantity: 6, custom_name: null }], styleOf, prices, none);
    expect(few.styles[0].below_minimum).toBe(true);
  });

  it("names a group by its style and items", () => {
    const items = [
      { id: "a", name: "Tank", style_id: "racer", price_group_id: "tank", position: 1 },
      { id: "b", name: "Racerback", style_id: "racer", price_group_id: "tank", position: 2 },
    ];
    expect(groupLabel(prices.groups[0], prices.styles, items)).toBe("Racer Jerseys: Tank, Racerback");
    expect(groupLabel(prices.groups[1], prices.styles, items)).toBe("Racer Jerseys");
  });

  it("leaves the design out: only an admin adds it, on the order", () => {
    const withDesign: PriceList = { ...prices, extras: [{ code: "design", label: "Design", unit_price: 200, per_order: true }] };
    const q = quote([{ item_id: "mens-tank", quantity: 14, custom_name: "ANA" }], styleOf, withDesign, none);
    expect(q.extras.map((e) => [e.code, e.pieces, e.total])).toEqual([["name_print", 14, 70]]);
    expect(q.total).toBe(14 * 30 + 70);
  });

  it("shows dollars", () => {
    expect(formatMoney(1234.5)).toBe("$1,234.50");
    expect(formatMoney(1234.5, "HKD")).toBe("HK$1,234.50");
  });

  it("prices from the HKD list in HKD, and leaves the total unknown while an HKD price is missing", () => {
    const lines = [{ item_id: "mens-tank", quantity: 12, custom_name: null }];
    const hkd: PriceList = {
      ...prices,
      tiers: prices.tiers.map((t) => ({ ...t, unit_price_hkd: t.price_group_id === "tank" ? t.unit_price * 8 : null })),
      addons: prices.addons.map((a) => ({ ...a, unit_price_hkd: a.id === "hi_vis" ? 15 : null })),
    };
    const q = quote(lines, styleOf, hkd, none, "HKD");
    expect(q.currency).toBe("HKD");
    expect(q.total).toBe(12 * 240);
    expect(quote(lines, styleOf, hkd, { addon_ids: ["hi_vis"] }, "HKD").total).toBe(12 * 240 + 12 * 15);
    // No HKD price for Heavyweight yet: the price isn't known.
    expect(quote(lines, styleOf, hkd, { addon_ids: ["heavyweight"] }, "HKD").total).toBeNull();
    expect(quote([{ item_id: "hoodie", quantity: 12, custom_name: null }], styleOf, hkd, none, "HKD").total).toBeNull();
    // The same order in USD is unchanged.
    expect(quote(lines, styleOf, hkd, none).total).toBe(12 * 30);
  });
});

describe("takesNames", () => {
  const addons = [
    { style_id: "racer", charge: "named" },
    { style_id: "hats", charge: "piece" },
  ];
  it("is true only for styles with a name print add-on", () => {
    expect(takesNames(addons, "racer")).toBe(true);
    expect(takesNames(addons, "hats")).toBe(false);
    expect(takesNames(addons, "beanies")).toBe(false);
  });
  it("allows names until the prices load, and for items without a style", () => {
    expect(takesNames(undefined, "hats")).toBe(true);
    expect(takesNames(addons, null)).toBe(true);
  });
});
