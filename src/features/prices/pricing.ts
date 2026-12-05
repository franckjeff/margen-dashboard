// What a custom order costs, from the price table admins keep on the Prices page (see the prices migration).
//
// Each item belongs to a style. The price per piece of a style depends on how many pieces the WHOLE order has, all
// styles together: the tier is the one with the highest starting quantity the order reaches (15 tanks and 15 hoodies
// are 30 pieces, priced at the 21-50 tier for both). A style has a minimum per order (11 pieces); fewer is still
// priced, at its first tier, and flagged. Extras cost a fixed amount per piece: Hi-Vis and Heavyweight on every piece
// when chosen for the order, the name print on every piece with a custom name. Design is charged once per order, only
// on orders an admin adds it to (so never here, where clubs see their price). Shipping is added later.

// position: where the style comes in the Prices page's columns and in each price, chosen by admins.
export type PriceGroup = { id: string; name: string; min_quantity: number; position: number };
export type PriceTier = { id: string; price_group_id: string; min_quantity: number; unit_price: number };
export type ExtraCode = "hi_vis" | "heavyweight" | "name_print" | "design";
// per_order: charged once per order (Design) rather than per piece.
export type PriceExtra = { code: ExtraCode; label: string; unit_price: number; per_order: boolean };
export type PriceList = { groups: PriceGroup[]; tiers: PriceTier[]; extras: PriceExtra[] };

export type QuoteLine = { item_id: string; quantity: number; custom_name: string | null };
export type QuoteOptions = { hi_vis: boolean; heavyweight: boolean };

export type StyleQuote = {
  group: PriceGroup;
  pieces: number;
  // The tier used: the quantity it starts at, and its price per piece; null when the style has no prices yet.
  tier_from: number | null;
  unit_price: number | null;
  total: number | null;
  // Fewer pieces than the style's minimum.
  below_minimum: boolean;
};
// A per-order extra counts as 1 piece at its fee.
export type ExtraQuote = { code: ExtraCode; label: string; pieces: number; unit_price: number; total: number; per_order?: boolean };
export type Quote = {
  pieces: number;
  styles: StyleQuote[];
  extras: ExtraQuote[];
  // Pieces of items that have no style yet, so they can't be priced.
  unpriced_pieces: number;
  // The order's total before shipping; null when part of it can't be priced.
  total: number | null;
};

// The order extras are listed in, as the database lists them.
const EXTRA_ORDER: ExtraCode[] = ["hi_vis", "heavyweight", "name_print", "design"];

// Rounds to cents, so totals add up as they're shown.
const cents = (n: number) => Math.round(n * 100) / 100;

// The tier a style uses for an order of this many pieces: the highest one the order reaches, or its first.
export function tierFor(tiers: PriceTier[], groupId: string, orderPieces: number): PriceTier | null {
  const own = tiers.filter((t) => t.price_group_id === groupId).sort((a, b) => a.min_quantity - b.min_quantity);
  return own.filter((t) => t.min_quantity <= orderPieces).at(-1) ?? own[0] ?? null;
}

export function quote(lines: QuoteLine[], styleOf: (itemId: string) => string | null, prices: PriceList, options: QuoteOptions): Quote {
  const pieces = lines.reduce((sum, l) => sum + l.quantity, 0);
  const piecesByGroup = new Map<string, number>();
  let unpriced = 0;
  for (const line of lines) {
    const groupId = styleOf(line.item_id);
    const group = groupId ? prices.groups.find((g) => g.id === groupId) : undefined;
    if (group) piecesByGroup.set(group.id, (piecesByGroup.get(group.id) ?? 0) + line.quantity);
    else unpriced += line.quantity;
  }

  const styles = prices.groups
    .filter((g) => piecesByGroup.has(g.id))
    .map((group): StyleQuote => {
      const groupPieces = piecesByGroup.get(group.id)!;
      const tier = tierFor(prices.tiers, group.id, pieces);
      return {
        group,
        pieces: groupPieces,
        tier_from: tier?.min_quantity ?? null,
        unit_price: tier?.unit_price ?? null,
        total: tier ? cents(tier.unit_price * groupPieces) : null,
        below_minimum: groupPieces < group.min_quantity,
      };
    });

  const named = lines.reduce((sum, l) => sum + (l.custom_name ? l.quantity : 0), 0);
  // How many pieces each extra applies to. A per-order one (Design) is only added by an admin, on the order.
  const appliesTo = (e: PriceExtra) =>
    e.per_order
      ? 0
      : e.code === "hi_vis"
        ? options.hi_vis
          ? pieces
          : 0
        : e.code === "heavyweight"
          ? options.heavyweight
            ? pieces
            : 0
          : e.code === "name_print"
            ? named
            : 0;
  const extras = [...prices.extras]
    .sort((a, b) => EXTRA_ORDER.indexOf(a.code) - EXTRA_ORDER.indexOf(b.code))
    .flatMap((extra): ExtraQuote[] => {
      const extraPieces = appliesTo(extra);
      return extraPieces
        ? [{ code: extra.code, label: extra.label, pieces: extraPieces, unit_price: extra.unit_price, total: cents(extra.unit_price * extraPieces), per_order: extra.per_order }]
        : [];
    });

  const priced = unpriced === 0 && styles.every((s) => s.total !== null);
  const total = priced ? cents([...styles.map((s) => s.total!), ...extras.map((e) => e.total)].reduce((a, b) => a + b, 0)) : null;
  return { pieces, styles, extras, unpriced_pieces: unpriced, total };
}

// Prices are in US dollars.
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const formatMoney = (n: number) => usd.format(n);

// A tier's range, e.g. "11–20 pieces" or "101+ pieces", from the style's tiers in order.
export function tierRange(tiers: PriceTier[], tier: PriceTier): string {
  const next = tiers
    .filter((t) => t.price_group_id === tier.price_group_id && t.min_quantity > tier.min_quantity)
    .sort((a, b) => a.min_quantity - b.min_quantity)[0];
  return next ? `${tier.min_quantity}–${next.min_quantity - 1} pieces` : `${tier.min_quantity}+ pieces`;
}

// The options chosen for the whole order, in words: "Hi-Vis, Heavyweight", or "Standard" with none.
export const optionsText = (o: { hi_vis: boolean; heavyweight: boolean }) =>
  [o.hi_vis && "Hi-Vis", o.heavyweight && "Heavyweight"].filter(Boolean).join(", ") || "Standard";

// A quote saved by the database on a request or an order (see the order_prices migration): the same shape, with the
// options it was worked out for. Numbers come back from the database as numbers.
export type SavedQuote = Quote & { options: QuoteOptions };
export const savedQuote = (json: unknown): SavedQuote | null =>
  json && typeof json === "object" && Array.isArray((json as SavedQuote).styles) ? (json as SavedQuote) : null;

// Whether an order's items or options changed since its price was worked out, so it should be priced again.
export const priceIsStale = (q: SavedQuote, order: { pieces: number; hi_vis: boolean; heavyweight: boolean }) =>
  q.pieces !== order.pieces || q.options.hi_vis !== order.hi_vis || q.options.heavyweight !== order.heavyweight;

// A saved price with another design fee, as set_order_design_fee would save it: to show the result while an admin
// types the fee, before it's saved.
export function withDesignFee(q: SavedQuote, fee: number): SavedQuote {
  const old = q.extras.find((e) => e.code === "design");
  if (!old) return q;
  const extras = q.extras.map((e) => (e.code === "design" ? { ...e, unit_price: fee, total: fee } : e));
  return { ...q, extras, total: q.total === null ? null : cents(q.total - old.total + fee) };
}
