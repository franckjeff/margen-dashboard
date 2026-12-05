import { useState } from "react";
import { DateTime } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useOrderPrice, usePrices, type Order } from "../../data/queries";
import { supabase, unwrap } from "../../lib/supabase";
import { QuoteTable } from "./QuoteSummary";
import { formatMoney, priceIsStale, savedQuote, withDesignFee } from "./pricing";

// An amount typed in a box: dollars with up to 2 decimals; empty is null ("not known yet" for shipping, "the
// default" for the design fee); undefined when it isn't an amount.
export function parseShipping(text: string): number | null | undefined {
  const t = text.trim().replace(/^\$/, "");
  if (!t) return null;
  return /^\d{1,7}(\.\d{1,2})?$/.test(t) ? Number(t) : undefined;
}

// An order's saved price (see the order_prices migration): what it was sold at, before shipping, the shipping cost
// once known, and the total. Admins price it (again) at today's prices and set the shipping; the order's club reads it.
// Factories never see it, and this isn't shown to them.
export function OrderPrice({ order, canEdit }: { order: Pick<Order, "id" | "pieces" | "hi_vis" | "heavyweight">; canEdit: boolean }) {
  const price = useOrderPrice(order.id);
  const [shippingText, setShippingText] = useState<string | null>(null);
  const [designText, setDesignText] = useState<string | null>(null);
  // An order has a design only when an admin adds one, at the Prices page's design price, which they can change.
  const prices = usePrices();
  const defaultDesign = prices.data?.extras.find((e) => e.code === "design")?.unit_price ?? null;
  const setDesign = useDbAction({
    tables: ["order_prices"],
    run: async (fee: number | null) => unwrap(await supabase.rpc("set_order_design_fee", { order_id: order.id, fee: fee as number })),
    success: (fee) => {
      setDesignText(null);
      return fee === null ? "The design is removed from the order." : `Design: ${formatMoney(fee)}.`;
    },
    failure: () => "Couldn't change the design fee",
  });
  const priceOrder = useDbAction({
    tables: ["order_prices"],
    run: async () => unwrap(await supabase.rpc("price_order", { order_id: order.id })),
    success: () => "The order is priced at today's prices.",
    failure: () => "Couldn't price the order",
  });
  const setShipping = useDbAction({
    tables: ["order_prices"],
    run: async (cost: number | null) =>
      unwrap(await supabase.from("order_prices").upsert({ order_id: order.id, shipping_cost: cost }, { onConflict: "order_id" }).select("order_id")),
    success: (cost) => {
      setShippingText(null);
      return cost === null ? "The shipping cost is cleared." : `Shipping: ${formatMoney(cost)}.`;
    },
    failure: () => "Couldn't save the shipping cost",
  });

  if (price.isPending) return <p className="empty">Loading the order amount…</p>;
  if (price.isError) return <p className="muted">The order amount couldn't load.</p>;
  const row = price.data;
  const saved = savedQuote(row?.quote);
  const shippingInvalid = shippingText !== null && parseShipping(shippingText) === undefined;
  const designFee = row?.design_fee ?? null;
  // Empty isn't an amount here: Remove design takes the design off.
  const designInvalid = designText !== null && parseShipping(designText) == null;
  // While an amount is typed and not saved yet, the card shows what the price and total will be once it is.
  const typedDesign = designText !== null && !designInvalid ? parseShipping(designText)! : null;
  const typedShipping = shippingText !== null && !shippingInvalid ? parseShipping(shippingText)! : undefined;
  const designUnsaved = typedDesign !== null && typedDesign !== designFee;
  const shippingUnsaved = typedShipping !== undefined && typedShipping !== (row?.shipping_cost ?? null);
  const q = saved && designUnsaved ? withDesignFee(saved, typedDesign) : saved;
  const subtotal = designUnsaved && q ? q.total : (row?.subtotal ?? null);
  const shipping = shippingUnsaved ? typedShipping : (row?.shipping_cost ?? null);
  const stale = saved !== null && priceIsStale(saved, order);
  // The summary adds up left to right: items and extras, the design, shipping, the total.
  const designAmount = q?.extras.find((e) => e.code === "design")?.total ?? 0;
  const itemsAmount = subtotal === null ? null : Math.round((subtotal - designAmount) * 100) / 100;

  return (
    <div className="stack">
      <h2>Order amount</h2>
      {q ? (
        <>
          <QuoteTable q={q} note={false} />
          <p className="muted small">
            Priced {row?.priced_at ? <DateTime value={row.priced_at} /> : ""} at that day's prices, in US dollars. The price per piece depends on
            the number of pieces in the whole order ({q.pieces}).
          </p>
        </>
      ) : (
        <p className="empty">{canEdit ? "Not priced yet." : "MARGEN will confirm the price of this order."}</p>
      )}
      {canEdit && stale && (
        <p className="notice">The items or options have changed since the order was priced. Price it again to bring the price up to date.</p>
      )}
      {canEdit && (!q || stale || subtotal === null) && (
        <div>
          <button type="button" className={q ? "" : "primary"} disabled={priceOrder.isPending} onClick={() => priceOrder.mutate(undefined)}>
            {q ? "Price again at today's prices" : "Price at today's prices"}
          </button>
        </div>
      )}
      <dl className="details across">
        <div>
          <dt>Items and extras</dt>
          <dd>{itemsAmount === null ? "Not known yet" : formatMoney(itemsAmount)}</dd>
        </div>
        {!canEdit && designAmount > 0 && (
          <div>
            <dt>Design</dt>
            <dd>{formatMoney(designAmount)}</dd>
          </div>
        )}
        {canEdit && (
          <div>
            <dt>Design</dt>
            <dd>
              {designFee === null ? (
                <>
                  <button
                    type="button"
                    disabled={setDesign.isPending || defaultDesign === null}
                    onClick={() => defaultDesign !== null && setDesign.mutate(defaultDesign)}
                  >
                    Add design{defaultDesign === null ? "" : ` (${formatMoney(defaultDesign)})`}
                  </button>
                  <span className="muted small"> No design on this order.</span>
                </>
              ) : (
                <>
                  <form
                    className="inline-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fee = parseShipping(designText ?? "");
                      if (fee !== undefined && fee !== null) setDesign.mutate(fee);
                    }}
                  >
                    <input
                      aria-label="Design fee for this order in US dollars"
                      inputMode="decimal"
                      autoComplete="off"
                      value={designText ?? designFee.toFixed(2)}
                      onChange={(e) => setDesignText(e.target.value)}
                      aria-invalid={designInvalid || undefined}
                    />
                    <button type="submit" disabled={designText === null || designInvalid || setDesign.isPending}>
                      Save
                    </button>
                    <button type="button" disabled={setDesign.isPending} onClick={() => setDesign.mutate(null)}>
                      Remove design
                    </button>
                  </form>
                  {designInvalid && <span className="muted small"> Enter an amount in dollars, e.g. 100.</span>}
                  {designUnsaved && <span className="muted small"> Not saved yet: press Enter or Save.</span>}
                </>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>Shipping</dt>
          <dd>
            {canEdit ? (
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const cost = parseShipping(shippingText ?? "");
                  if (cost !== undefined) setShipping.mutate(cost);
                }}
              >
                <input
                  aria-label="Shipping cost in US dollars"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="e.g. 85.50"
                  value={shippingText ?? (shipping === null ? "" : shipping.toFixed(2))}
                  onChange={(e) => setShippingText(e.target.value)}
                  aria-invalid={shippingInvalid || undefined}
                />
                <button type="submit" disabled={shippingText === null || shippingInvalid || setShipping.isPending}>
                  Save
                </button>
              </form>
            ) : shipping === null ? (
              "Added once it's known"
            ) : (
              formatMoney(shipping)
            )}
            {shippingInvalid && <span className="muted small"> Enter an amount in dollars, e.g. 85.50, or leave it empty.</span>}
            {shippingUnsaved && <span className="muted small"> Not saved yet: press Enter or Save.</span>}
          </dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd className="strong">{subtotal === null ? "Not known yet" : shipping === null ? `${formatMoney(subtotal)} + shipping` : formatMoney(subtotal + shipping)}</dd>
        </div>
      </dl>
    </div>
  );
}
