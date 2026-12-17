import { useState } from "react";
import { DateTime } from "../../components/ui";
import { useDbAction } from "../../data/mutations";
import { useOrderPrice, usePrices, type Order } from "../../data/queries";
import { supabase, unwrap } from "../../lib/supabase";
import { QuoteTable } from "./QuoteSummary";
import { asCurrency, formatMoney, priceIn, priceIsStale, savedQuote, withDesignFee, type Currency } from "./pricing";

// An amount typed in a box: dollars (US or Hong Kong, the order's currency) with up to 2 decimals; empty is null ("not known yet" for shipping, "the
// default" for the design fee); undefined when it isn't an amount.
export function parseShipping(text: string): number | null | undefined {
  const t = text.trim().replace(/^(US|HK)?\$/i, "");
  if (!t) return null;
  return /^\d{1,7}(\.\d{1,2})?$/.test(t) ? Number(t) : undefined;
}

// An order's saved price (see the order_prices migration): what it was sold at, before shipping, the shipping cost
// once known, and the total. Admins price it (again) at today's prices and set the shipping; the order's club reads it.
// Factories never see it, and this isn't shown to them. Its amounts are in the currency it was priced in; an order not
// priced yet is in its organization's currency.
export function OrderPrice({
  order,
  canEdit,
}: {
  order: Pick<Order, "id" | "pieces" | "hi_vis" | "heavyweight"> & { organization?: Order["organization"] };
  canEdit: boolean;
}) {
  const price = useOrderPrice(order.id);
  const orgCurrency = asCurrency(order.organization?.currency);
  const cur = asCurrency(price.data?.currency ?? orgCurrency);
  const money = (n: number) => formatMoney(n, cur);
  const dollars = cur === "HKD" ? "Hong Kong dollars" : "US dollars";
  const [shippingText, setShippingText] = useState<string | null>(null);
  const [designText, setDesignText] = useState<string | null>(null);
  // An order has a design only when an admin adds one, at the Prices page's design price, which they can change.
  const prices = usePrices();
  const designExtra = prices.data?.extras.find((e) => e.code === "design");
  const defaultDesign = designExtra ? priceIn(designExtra, cur) : null;
  const setDesign = useDbAction({
    tables: ["order_prices"],
    run: async (fee: number | null) => unwrap(await supabase.rpc("set_order_design_fee", { order_id: order.id, fee: fee as number })),
    success: (fee) => {
      setDesignText(null);
      return fee === null ? "The design is removed from the order." : `Design: ${money(fee)}.`;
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
      return cost === null ? "The shipping cost is cleared." : `Shipping: ${money(cost)}.`;
    },
    failure: () => "Couldn't save the shipping cost",
  });

  const setDiscount = useDbAction({
    tables: ["order_prices"],
    run: async (d: Discount) =>
      unwrap(
        await supabase
          .from("order_prices")
          .upsert(
            {
              order_id: order.id,
              discount_percent: d?.kind === "percent" ? d.value : null,
              discount_amount: d?.kind === "amount" ? d.value : null,
              discount_reason: d ? d.reason || null : null,
            },
            { onConflict: "order_id" },
          )
          .select("order_id"),
      ),
    success: (d) => (d ? `Discount: ${d.kind === "percent" ? `${d.value}%` : money(d.value)} off.` : "The discount is removed."),
    failure: () => "Couldn't save the discount",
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
  // What comes off, as the database works it out: a percentage of the price before shipping, or an amount, never more.
  const percent = row?.discount_percent ?? null;
  const amountOff = row?.discount_amount ?? null;
  const discount = subtotal === null ? null : percent !== null ? Math.round(subtotal * percent) / 100 : amountOff !== null ? Math.min(amountOff, subtotal) : 0;
  const afterDiscount = subtotal === null || discount === null ? null : Math.round((subtotal - discount) * 100) / 100;
  const discountLabel = percent !== null ? `Discount (${percent}%)` : "Discount";

  return (
    <div className="stack">
      <h2>Order amount</h2>
      {q ? (
        <>
          <QuoteTable q={q} note={false} />
          <p className="muted small">
            Priced {row?.priced_at ? <DateTime value={row.priced_at} /> : ""} at that day's prices, in {dollars}. The price per piece depends on
            the number of pieces in the whole order ({q.pieces}).
          </p>
        </>
      ) : (
        <p className="empty">{canEdit ? "Not priced yet." : "MARGEN will confirm the price of this order."}</p>
      )}
      {canEdit && row && row.currency !== orgCurrency && (
        <p className="notice">
          This order is priced in {row.currency}, and its organization now uses {orgCurrency}. Price it again to price it in {orgCurrency}: its design fee and
          shipping are then cleared, to enter again in {orgCurrency}.
        </p>
      )}
      {canEdit && stale && (
        <p className="notice">The items or options have changed since the order was priced. Price it again to bring the price up to date.</p>
      )}
      {canEdit && (!q || stale || subtotal === null || (row !== null && row.currency !== orgCurrency)) && (
        <div>
          <button type="button" className={q ? "" : "primary"} disabled={priceOrder.isPending} onClick={() => priceOrder.mutate(undefined)}>
            {q ? "Price again at today's prices" : "Price at today's prices"}
          </button>
        </div>
      )}
      <dl className="details across">
        <div>
          <dt>Items and extras</dt>
          <dd>{itemsAmount === null ? "Not known yet" : money(itemsAmount)}</dd>
        </div>
        {!canEdit && designAmount > 0 && (
          <div>
            <dt>Design</dt>
            <dd>{money(designAmount)}</dd>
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
                    Add design{defaultDesign === null ? "" : ` (${money(defaultDesign)})`}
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
                      aria-label={`Design fee for this order in ${dollars}`}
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
        {(canEdit || (discount ?? 0) > 0 || percent !== null || amountOff !== null) && (
          <div>
            <dt>{discountLabel}</dt>
            <dd>
              {(percent !== null || amountOff !== null) && (
                <>
                  {discount === null ? "Once the order is priced" : `− ${money(discount)}`}
                  {row?.discount_reason && <span className="muted"> {row.discount_reason}</span>}
                </>
              )}
              {canEdit && (
                <DiscountForm
                  key={`${percent}-${amountOff}-${row?.discount_reason}`}
                  current={percent !== null ? { kind: "percent", value: percent, reason: row?.discount_reason ?? "" } : amountOff !== null ? { kind: "amount", value: amountOff, reason: row?.discount_reason ?? "" } : null}
                  currency={cur}
                  busy={setDiscount.isPending}
                  onSave={(d) => setDiscount.mutate(d)}
                />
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
                  aria-label={`Shipping cost in ${dollars}`}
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
              money(shipping)
            )}
            {shippingInvalid && <span className="muted small"> Enter an amount in dollars, e.g. 85.50, or leave it empty.</span>}
            {shippingUnsaved && <span className="muted small"> Not saved yet: press Enter or Save.</span>}
          </dd>
        </div>
        <div>
          <dt>Total</dt>
          <dd className="strong">
            {afterDiscount === null ? "Not known yet" : shipping === null ? `${money(afterDiscount)} + shipping` : money(afterDiscount + shipping)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

// A discount an admin sets: a percentage or an amount off the order's price before shipping, with an optional reason
// the club also sees. null takes it off.
type Discount = { kind: "percent" | "amount"; value: number; reason: string } | null;

function DiscountForm({
  current,
  currency,
  busy,
  onSave,
}: {
  current: Discount;
  currency: Currency;
  busy: boolean;
  onSave: (d: Discount) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"percent" | "amount">(current?.kind ?? "percent");
  const [text, setText] = useState(current ? String(current.value) : "");
  const [reason, setReason] = useState(current?.reason ?? "");
  if (!open)
    return (
      <span className="inline-form">
        <button type="button" disabled={busy} onClick={() => setOpen(true)}>
          {current ? "Change" : "Add discount"}
        </button>
        {current && (
          <button type="button" disabled={busy} onClick={() => onSave(null)}>
            Remove discount
          </button>
        )}
        {!current && <span className="muted small"> No discount on this order.</span>}
      </span>
    );
  const value = kind === "percent" ? parsePercent(text) : parseShipping(text);
  const invalid = value === undefined || value === null || value <= 0;
  return (
    <form
      className="inline-form discount-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) onSave({ kind, value: value!, reason: reason.trim() });
        setOpen(false);
      }}
    >
      <select aria-label="Discount as" value={kind} onChange={(e) => setKind(e.target.value as "percent" | "amount")}>
        <option value="percent">% off</option>
        <option value="amount">{currency === "HKD" ? "HK$" : "US$"} off</option>
      </select>
      <input
        aria-label={kind === "percent" ? "Discount in percent" : `Discount in ${currency}`}
        inputMode="decimal"
        autoComplete="off"
        placeholder={kind === "percent" ? "e.g. 10" : "e.g. 150"}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-invalid={(text !== "" && invalid) || undefined}
        autoFocus
      />
      <input
        aria-label="Reason for the discount (the club sees it)"
        placeholder="Reason (optional, the club sees it)"
        maxLength={200}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <button type="submit" className="primary" disabled={invalid || busy}>
        Save
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {text !== "" && invalid && (
        <span className="muted small"> {kind === "percent" ? "Enter a percentage above 0, up to 100." : "Enter an amount above 0."}</span>
      )}
    </form>
  );
}

// A percentage typed in a box: above 0, up to 100, with up to 2 decimals; undefined when it isn't one.
export function parsePercent(text: string): number | undefined {
  const t = text.trim().replace(/%$/, "").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return undefined;
  const n = Number(t);
  return n > 0 && n <= 100 ? n : undefined;
}
