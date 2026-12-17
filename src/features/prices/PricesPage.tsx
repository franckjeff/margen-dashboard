import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { QueryGate } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import { usePrices } from "../../data/queries";
import { supabase, unwrap } from "../../lib/supabase";
import { PriceHistory } from "./PriceHistory";
import { COUNT_RULE, MONEY_RULE, SavedInput, parseCount, parseMoney } from "./SavedInput";
import { CURRENCIES, formatMoney, priceIn, tierRange, type Currency, type PriceExtra, type PriceGroup, type PriceList, type Style, type StyleTier } from "./pricing";

// The price table for custom orders (admins only): a price per piece for each style's price group and quantity tier,
// and the extras (see the styles_items_genders migration). Every value is saved when its box is left, like an order's
// lines. Styles, their minimums and price groups are kept on the Items page, beside the items in them.
// The tier is picked by the quantity of the whole order (see pricing.ts); clubs see the result as a quote when
// they order.
export function PricesPage() {
  const prices = usePrices();
  return (
    <>
      <div className="page-head">
        <div className="title-block">
          <h1>Prices</h1>
          <p className="muted">
            In US dollars and Hong Kong dollars, per piece: each organization is priced in its own currency, set on its page. An HKD order isn't priced until its HKD prices are entered. Each style has its own quantity tiers, and its first tier is its minimum per order; the tier is picked by the number of pieces in the whole order, all styles
            together. Shipping is added later, once it's known.
          </p>
        </div>
      </div>
      <QueryGate queries={[prices]}>
        {() => (
          <div className="detail-grid stacked titles-outside">
            <section className="card section">
              <TierTable prices={prices.data!} />
            </section>
            <section className="card section">
              <ExtrasTable extras={prices.data!.extras} />
            </section>
            <section className="card section">
              <PriceHistory />
            </section>
          </div>
        )}
      </QueryGate>
    </>
  );
}


// One row per tier (the quantities it starts at, across every style), one column per style: like the printed table.
// The prices per piece: one table per style with price groups, each with its own quantity tiers.
function TierTable({ prices }: { prices: PriceList }) {
  // The styles with groups, each with its own table.
  const headed = prices.styles.map((st) => ({ style: st, groups: prices.groups.filter((g) => g.style_id === st.id) })).filter((x) => x.groups.length);
  return (
    <>
      <h2>Price per piece</h2>
      {headed.length ? (
        headed.map(({ style, groups }) => <StyleTiers key={style.id} style={style} groups={groups} prices={prices} />)
      ) : (
        <p className="empty">
          Add a style and its price groups on the <Link to="/items">Items</Link> page, then their prices here.
        </p>
      )}
    </>
  );
}

// One style's prices: its own quantity tiers (rows) and a price for each of its groups (columns). Moving, adding or
// removing a tier changes only this style; the style's minimum per order is where its first tier starts. The tier is
// still picked by the pieces in the whole order, all styles together.
function StyleTiers({ style, groups, prices }: { style: Style; groups: PriceGroup[]; prices: PriceList }) {
  const ask = useConfirm();
  const { notify } = useNotice();
  const own = prices.styleTiers.filter((t) => t.style_id === style.id).sort((a, b) => a.min_quantity - b.min_quantity);
  const starts = own.map((t) => t.min_quantity);
  const itemNames = (g: PriceGroup) => prices.items.filter((i) => i.price_group_id === g.id).map((i) => i.name).join(", ");
  const priceOf = (group: PriceGroup, tier: StyleTier) => prices.tiers.find((t) => t.price_group_id === group.id && t.style_tier_id === tier.id);

  const setPrice = useDbAction({
    tables: ["price_tiers"],
    run: async ({ group, tier, price, currency }: { group: PriceGroup; tier: StyleTier; price: number; currency: Currency }) => {
      const current = priceOf(group, tier);
      const field = currency === "HKD" ? { unit_price_hkd: price } : { unit_price: price };
      if (current)
        expectRows(
          unwrap(await supabase.from("price_tiers").update(field).eq("id", current.id).select("id")),
          "The price wasn't saved. You may not have permission.",
        );
      else
        unwrap(
          await supabase
            .from("price_tiers")
            .insert({ price_group_id: group.id, style_tier_id: tier.id, min_quantity: tier.min_quantity, unit_price: price }),
        );
    },
    success: ({ group, tier, price, currency }) => `${group.name}, from ${tier.min_quantity} pieces: ${formatMoney(price, currency)}.`,
    failure: () => "Couldn't save the price",
  });
  // Moving a tier moves its prices with it (the database does that).
  const moveTier = useDbAction({
    tables: ["style_tiers", "price_tiers"],
    run: async ({ tier, to }: { tier: StyleTier; to: number }) =>
      expectRows(unwrap(await supabase.from("style_tiers").update({ min_quantity: to }).eq("id", tier.id).select("id")), "The tier wasn't changed."),
    success: ({ to }) => `${style.name}: the tier now starts at ${to} pieces.`,
    failure: () => "Couldn't change the tier",
  });
  const removeTier = useDbAction({
    tables: ["style_tiers", "price_tiers"],
    run: async (tier: StyleTier) =>
      expectRows(unwrap(await supabase.from("style_tiers").delete().eq("id", tier.id).select("id")), "The tier wasn't removed."),
    success: (tier) => `${style.name}: removed the tier from ${tier.min_quantity} pieces.`,
    failure: () => "Couldn't remove the tier",
  });
  // A new tier starts with each group's price at that quantity today, to change from there; a group with no price yet
  // gets an empty box to type it in.
  const addTier = useDbAction({
    tables: ["style_tiers", "price_tiers"],
    run: async (start: number) => {
      const tier = unwrap(await supabase.from("style_tiers").insert({ style_id: style.id, min_quantity: start }).select("id").single()) as { id: string };
      const rows = groups.flatMap((g) => {
        const mine = prices.tiers.filter((t) => t.price_group_id === g.id).sort((a, b) => a.min_quantity - b.min_quantity);
        const current = mine.filter((t) => t.min_quantity <= start).at(-1) ?? mine[0];
        return current ? [{ price_group_id: g.id, style_tier_id: tier.id, min_quantity: start, unit_price: current.unit_price }] : [];
      });
      if (rows.length) unwrap(await supabase.from("price_tiers").insert(rows));
    },
    success: (start) => `${style.name}: added a tier from ${start} pieces. Type or change its prices.`,
    failure: () => "Couldn't add the tier",
  });
  const [newStart, setNewStart] = useState("");

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    const start = parseCount(newStart);
    if (start === null) return notify("error", COUNT_RULE);
    if (starts.includes(start)) return notify("error", `${style.name} already has a tier from ${start} pieces.`);
    addTier.mutate(start, { onSuccess: () => setNewStart("") });
  };

  return (
    <div className="style-prices">
      <h3>{style.name}</h3>
      {own.length > 0 && (
        <div className="table-wrap">
          <table className="static price-table">
            <thead>
              <tr>
                <th title="Pieces in the whole order, all styles together">From</th>
                {groups.map((g) => (
                  <th key={g.id}>
                    Group {g.number}
                    <span className="group-items">{itemNames(g) || "No items yet"}</span>
                  </th>
                ))}
                <th>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {own.map((tier) => (
                <tr key={tier.id}>
                  <td className="tier-start">
                    <SavedInput
                      value={String(tier.min_quantity)}
                      label={`${style.name}, first quantity of the tier from ${tier.min_quantity} pieces`}
                      className="qty"
                      parse={parseCount}
                      rule={COUNT_RULE}
                      disabled={moveTier.isPending}
                      save={(text) => {
                        const to = Number(text);
                        if (to !== tier.min_quantity && starts.includes(to)) return notify("error", `${style.name} already has a tier from ${to} pieces.`);
                        moveTier.mutate({ tier, to });
                      }}
                    />
                    <span className="muted small">{tierRange(starts, tier.min_quantity)}</span>
                  </td>
                  {groups.map((g) => {
                    const price = priceOf(g, tier);
                    // The USD price, and the same price in the HKD price list, once there's a USD one.
                    return (
                      <td key={g.id}>
                        <div className="price-pair">
                          {CURRENCIES.map((c) => (
                            <label key={c} className="price-in">
                              <span className="muted small">{c === "HKD" ? "HK$" : "US$"}</span>
                              <SavedInput
                                value={price && priceIn(price, c) !== null ? String(priceIn(price, c)) : ""}
                                label={`${g.label || g.name}, price per piece from ${tier.min_quantity} pieces, in ${c}`}
                                className="qty"
                                parse={parseMoney}
                                rule={MONEY_RULE}
                                disabled={setPrice.isPending || (c === "HKD" && !price)}
                                save={(text) => setPrice.mutate({ group: g, tier, price: Number(text), currency: c })}
                              />
                            </label>
                          ))}
                        </div>
                      </td>
                    );
                  })}
                  <td className="tier-remove">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove the ${style.name} tier from ${tier.min_quantity} pieces`}
                      title="Remove this tier"
                      disabled={removeTier.isPending}
                      onClick={async () => (await ask(`Remove the ${style.name} tier from ${tier.min_quantity} pieces, with its prices?`)) && removeTier.mutate(tier)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!own.length && (
        <p className="muted small">No tiers yet. Add its first tier, e.g. from 11 pieces: that's also its minimum per order. Then type its prices.</p>
      )}
      <form className="line-form" onSubmit={onAdd}>
        <input
          type="number"
          className="qty"
          min={1}
          step={1}
          placeholder="From"
          aria-label={`New ${style.name} tier starts at this many pieces`}
          value={newStart}
          onChange={(e) => setNewStart(e.target.value)}
        />
        <button type="submit" disabled={addTier.isPending}>
          Add tier
        </button>
      </form>
    </div>
  );
}

function ExtrasTable({ extras }: { extras: PriceExtra[] }) {
  const save = useDbAction({
    tables: ["price_extras"],
    run: async ({ extra, row }: { extra: PriceExtra; row: { label?: string; unit_price?: number; unit_price_hkd?: number } }) =>
      expectRows(
        unwrap(await supabase.from("price_extras").update(row).eq("code", extra.code).select("code")),
        "The extra wasn't saved. You may not have permission.",
      ),
    success: ({ extra, row }) => `Saved ${row.label ?? extra.label}.`,
    failure: ({ extra }) => `Couldn't save ${extra.label}`,
  });
  const appliesTo: Record<PriceExtra["code"], string> = {
    hi_vis: "Every piece, when chosen for the order",
    heavyweight: "Every piece, when chosen for the order",
    name_print: "Every piece with a custom name",
    design: "Once per order, when an admin adds a design in the order's Order amount section (they can change its price there)",
  };
  return (
    <>
      <h2>Extras</h2>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Extra</th>
              <th>Added to</th>
              <th className="num">Price (USD)</th>
              <th className="num">Price (HKD)</th>
            </tr>
          </thead>
          <tbody>
            {extras.map((e) => (
              <tr key={e.code}>
                <td>
                  <SavedInput
                    value={e.label}
                    label={`Name of the ${e.label} extra`}
                    className="custom-name"
                    parse={(text) => (text ? text : null)}
                    rule="The extra needs a name."
                    save={(text) => save.mutate({ extra: e, row: { label: text } })}
                  />
                </td>
                <td className="muted">{appliesTo[e.code]}</td>
                {CURRENCIES.map((c) => (
                  <td key={c} className="num">
                    <SavedInput
                      value={priceIn(e, c) === null ? "" : String(priceIn(e, c))}
                      label={`${e.label}, price ${e.per_order ? "per order" : "per piece"}, in ${c}`}
                      className="qty"
                      parse={parseMoney}
                      rule={MONEY_RULE}
                      save={(text) => save.mutate({ extra: e, row: c === "HKD" ? { unit_price_hkd: Number(text) } : { unit_price: Number(text) } })}
                    />
                    <span className="muted small"> {e.per_order ? "per order" : "a piece"}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
