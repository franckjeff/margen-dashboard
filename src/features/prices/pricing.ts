// What a custom order costs, from the price table admins keep on the Prices page (see the prices migration).
//
// Each item belongs to a style (Racer Jerseys) and one of its numbered price groups (Group 1: Tank, Racerback); see the
// styles_items_genders migration. The price per piece of a group depends on how many pieces the WHOLE order has, all
// styles together: the tier is the one with the highest starting quantity the order reaches (15 tanks and 15 hoodies
// are 30 pieces, priced at the 21-50 tier for both). A style has a minimum per order (11 pieces), counted over all its
// groups; fewer is still priced, at its first tier, and flagged. Each style has its own tiers (see the style_tiers
// migration), and its minimum is where its first tier starts. Add-ons belong to a style (see the style_addons
// migration): one charged per piece is added to every piece of its style when ticked for the order, one charged per
// order once when ticked and the order has its style, and the name print to every piece of its style with a custom
// name, ticked or not. Design is charged once per order, only on orders an admin adds it to (so never here, where clubs
// see their price). Shipping is added later.

// A style: its name, its place in the lists, and its minimum per order (where its first tier starts).
// sizes: the sizes the style comes in, in the master order (none chosen: every size).
export type Style = { id: string; name: string; position: number; min_quantity: number; sizes: string[] };
// A style's numbered price group. name ("Racer Jerseys · Group 1"), position and min_quantity come from its style;
// label is what a price calls it, its style and items ("Racer Jerseys: Tank, Racerback").
export type PriceGroup = { id: string; name: string; min_quantity: number; position: number; style_id: string; number: number; label: string };
// An item, with its style and price group, as the prices need it.
export type PricedItem = { id: string; name: string; style_id: string; price_group_id: string | null; position: number };
// A style's quantity tier, and a group's price in one of its style's tiers.
export type StyleTier = { id: string; style_id: string; min_quantity: number };
// unit_price_hkd: the same price in the HKD price list, null until entered.
export type PriceTier = { id: string; price_group_id: string; min_quantity: number; unit_price: number; unit_price_hkd?: number | null; style_tier_id?: string };
// The design fee, the one extra for the whole order whatever its styles.
export type ExtraCode = "design";
// per_order: charged once per order (Design) rather than per piece.
export type PriceExtra = { code: ExtraCode; label: string; unit_price: number; unit_price_hkd?: number | null; per_order: boolean };
// How an add-on is charged: on each piece of its style, once per order, or on each piece of its style with a custom name.
export const ADDON_CHARGES = [
  { value: "piece", label: "A piece" },
  { value: "order", label: "Per order" },
  { value: "named", label: "A named piece" },
] as const;
export type AddonCharge = (typeof ADDON_CHARGES)[number]["value"];
// A style's add-on, e.g. Racer Jerseys: Hi-Vis colour (Fluro), $2 a piece. A named one is never ticked: it's charged
// on every piece of its style with a custom name.
export type StyleAddon = { id: string; style_id: string; label: string; unit_price: number; unit_price_hkd?: number | null; charge: AddonCharge; position: number };
// An add-on's name, as everyone signed in can read it (without its price): factories see an order's add-ons too.
export type AddonName = { id: string; style_id: string; style: string; label: string; charge: AddonCharge; position: number };

// The currencies an organization can be priced in (see the currencies migration): USD, or the HKD price list.
export const CURRENCIES = ["USD", "HKD"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const asCurrency = (c: unknown): Currency => (c === "HKD" ? "HKD" : "USD");
export const currencyName = (c: Currency) => (c === "HKD" ? "HKD (Hong Kong dollars)" : "USD (US dollars)");
// A price in a currency's list; null when the HKD price isn't entered yet.
export const priceIn = (p: { unit_price: number; unit_price_hkd?: number | null }, currency: Currency): number | null =>
  currency === "HKD" ? (p.unit_price_hkd ?? null) : p.unit_price;
// Whether a style's pieces can have a custom name: it has a name print add-on (charged on each named piece). Until
// the prices load, or for an item without a style, they can.
export const takesNames = (addons: { style_id: string; charge: string }[] | undefined, styleId?: string | null) =>
  !addons || !styleId || addons.some((a) => a.style_id === styleId && a.charge === "named");
export type PriceList = { styles: Style[]; styleTiers: StyleTier[]; groups: PriceGroup[]; tiers: PriceTier[]; extras: PriceExtra[]; addons: StyleAddon[]; items: PricedItem[] };

export type QuoteLine = { item_id: string; quantity: number; custom_name: string | null };
// The add-ons ticked for the order.
export type QuoteOptions = { addon_ids: string[] };

// group: the price group, named by its label, with its style's minimum.
export type StyleQuote = {
  group: { id: string; name: string; min_quantity: number };
  pieces: number;
  // The tier used: the quantity it starts at, and its price per piece; null when the style has no prices yet.
  tier_from: number | null;
  unit_price: number | null;
  total: number | null;
  // Fewer pieces of the group's style (all its groups) than the style's minimum.
  below_minimum: boolean;
};
// An add-on (code: its id; style: its style's name) or the design fee (code "design"). A per-order one counts as 1 piece
// at its fee. unit_price and total are null when it has no price in the currency. Quotes saved before add-ons had codes
// such as "hi_vis", and no style.
export type ExtraQuote = { code: string; label: string; style?: string; pieces: number; unit_price: number | null; total: number | null; per_order?: boolean };
export type Quote = {
  pieces: number;
  // The currency the amounts are in; quotes saved before currencies were added are in USD.
  currency?: Currency;
  styles: StyleQuote[];
  extras: ExtraQuote[];
  // Pieces of items that have no style yet, so they can't be priced.
  unpriced_pieces: number;
  // The order's total before shipping; null when part of it can't be priced.
  total: number | null;
};

// Rounds to cents, so totals add up as they're shown.
const cents = (n: number) => Math.round(n * 100) / 100;

// The tier a style uses for an order of this many pieces: the highest one the order reaches, or its first.
export function tierFor(tiers: PriceTier[], groupId: string, orderPieces: number): PriceTier | null {
  const own = tiers.filter((t) => t.price_group_id === groupId).sort((a, b) => a.min_quantity - b.min_quantity);
  return own.filter((t) => t.min_quantity <= orderPieces).at(-1) ?? own[0] ?? null;
}

export function quote(
  lines: QuoteLine[],
  styleOf: (itemId: string) => string | null,
  prices: PriceList,
  options: QuoteOptions,
  currency: Currency = "USD",
): Quote {
  const pieces = lines.reduce((sum, l) => sum + l.quantity, 0);
  const piecesByGroup = new Map<string, number>();
  let unpriced = 0;
  for (const line of lines) {
    const groupId = styleOf(line.item_id);
    const group = groupId ? prices.groups.find((g) => g.id === groupId) : undefined;
    if (group) piecesByGroup.set(group.id, (piecesByGroup.get(group.id) ?? 0) + line.quantity);
    else unpriced += line.quantity;
  }

  const piecesOfStyle = (styleId: string) =>
    prices.groups.filter((g) => g.style_id === styleId).reduce((sum, g) => sum + (piecesByGroup.get(g.id) ?? 0), 0);
  const styleOfGroup = (g: PriceGroup) => prices.styles.find((s) => s.id === g.style_id);
  const styles = prices.groups
    .filter((g) => piecesByGroup.has(g.id))
    .map((group): StyleQuote => {
      const groupPieces = piecesByGroup.get(group.id)!;
      const tier = tierFor(prices.tiers, group.id, pieces);
      const unit = tier ? priceIn(tier, currency) : null;
      const minimum = styleOfGroup(group)?.min_quantity ?? group.min_quantity;
      return {
        group: { id: group.id, name: group.label, min_quantity: minimum },
        pieces: groupPieces,
        tier_from: tier?.min_quantity ?? null,
        unit_price: unit,
        total: unit === null ? null : cents(unit * groupPieces),
        below_minimum: piecesOfStyle(group.style_id) < minimum,
      };
    });

  // Each style's add-ons on its own pieces, in the Prices page's order. A per-order one (Design) is only added by an
  // admin, on the order.
  const ticked = new Set(options.addon_ids);
  const stylePosition = (id: string) => prices.styles.find((st) => st.id === id)?.position ?? 0;
  const namedOfStyle = (styleId: string) =>
    lines.reduce((sum, l) => {
      const group = prices.groups.find((g) => g.id === styleOf(l.item_id));
      return sum + (l.custom_name && group?.style_id === styleId ? l.quantity : 0);
    }, 0);
  const extras = [...prices.addons]
    .sort((a, b) => stylePosition(a.style_id) - stylePosition(b.style_id) || a.position - b.position || a.id.localeCompare(b.id))
    .flatMap((addon): ExtraQuote[] => {
      const stylePieces = piecesOfStyle(addon.style_id);
      const addonPieces =
        addon.charge === "named"
          ? namedOfStyle(addon.style_id)
          : !ticked.has(addon.id)
            ? 0
            : addon.charge === "order"
              ? Math.min(stylePieces, 1)
              : stylePieces;
      const unit = priceIn(addon, currency);
      const style = prices.styles.find((st) => st.id === addon.style_id)?.name;
      return addonPieces
        ? [{ code: addon.id, label: addon.label, style, pieces: addonPieces, unit_price: unit, total: unit === null ? null : cents(unit * addonPieces), per_order: addon.charge === "order" }]
        : [];
    });

  const priced = unpriced === 0 && styles.every((s) => s.total !== null) && extras.every((e) => e.total !== null);
  const total = priced ? cents([...styles.map((s) => s.total!), ...extras.map((e) => e.total!)].reduce((a, b) => a + b, 0)) : null;
  return { pieces, currency, styles, extras, unpriced_pieces: unpriced, total };
}

// An amount in its currency: $1,234.00 or HK$1,234.00.
const money: Record<Currency, Intl.NumberFormat> = {
  USD: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }),
  HKD: new Intl.NumberFormat("en-US", { style: "currency", currency: "HKD" }),
};
export const formatMoney = (n: number, currency: Currency = "USD") => money[currency].format(n);

// A tier's range, e.g. "11–20 pieces" or "101+ pieces", from where the style's tiers start.
export function tierRange(starts: number[], start: number): string {
  const next = starts.filter((s) => s > start).sort((a, b) => a - b)[0];
  return next === undefined ? `${start}+ pieces` : `${start}–${next - 1} pieces`;
}

// The add-ons ticked for an order, in words: "Racer Jerseys: Hi-Vis colour (Fluro)", or "None".
export const addonsText = (ids: string[] | null | undefined, names: AddonName[]) =>
  names
    .filter((a) => (ids ?? []).includes(a.id))
    .map((a) => `${a.style}: ${a.label}`)
    .join(", ") || "None";

// A quote saved by the database on a request or an order (see the order_prices migration): the same shape, with the
// options it was worked out for. Numbers come back from the database as numbers.
export type SavedQuote = Quote & { options: Partial<QuoteOptions> };
export const savedQuote = (json: unknown): SavedQuote | null =>
  json && typeof json === "object" && Array.isArray((json as SavedQuote).styles) ? (json as SavedQuote) : null;

// Whether an order's items or options changed since its price was worked out, so it should be priced again.
export const priceIsStale = (q: SavedQuote, order: { pieces: number; addon_ids: string[] }) => {
  const saved = [...(q.options.addon_ids ?? [])].sort();
  const now = [...order.addon_ids].sort();
  return q.pieces !== order.pieces || saved.length !== now.length || saved.some((id, i) => id !== now[i]);
};

// A saved price with another design fee, as set_order_design_fee would save it: to show the result while an admin
// types the fee, before it's saved.
export function withDesignFee(q: SavedQuote, fee: number): SavedQuote {
  const old = q.extras.find((e) => e.code === "design");
  if (!old) return q;
  const extras = q.extras.map((e) => (e.code === "design" ? { ...e, unit_price: fee, total: fee } : e));
  return { ...q, extras, total: q.total === null ? null : cents(q.total - (old.total ?? 0) + fee) };
}

// A group's label: its style and its items, e.g. "Racer Jerseys: Tank, Racerback" (as the database's
// price_group_label), or the style alone while it has none.
export function groupLabel(group: { id: string; style_id: string }, styles: Style[], items: PricedItem[]): string {
  const style = styles.find((s) => s.id === group.style_id)?.name ?? "";
  const names = items
    .filter((i) => i.price_group_id === group.id)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
    .map((i) => i.name);
  return names.length ? `${style}: ${names.join(", ")}` : style;
}

// The genders an item comes in, in this order, each with its own item ID (code).
export const GENDERS = [
  { value: "men", label: "Men" },
  { value: "women", label: "Women" },
  { value: "junior", label: "Junior" },
  { value: "unisex", label: "Unisex" },
] as const;
export type Gender = (typeof GENDERS)[number]["value"];
export const genderLabel = (g: string) => GENDERS.find((x) => x.value === g)?.label ?? g;
export const genderOrder = (g: string) => {
  const n = GENDERS.findIndex((x) => x.value === g);
  return n < 0 ? GENDERS.length : n;
};
