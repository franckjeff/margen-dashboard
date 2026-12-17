import type { ReactNode } from "react";
import { asCurrency, formatMoney, quote, type Currency, type PriceList, type Quote, type QuoteLine, type QuoteOptions } from "./pricing";

// What an order costs at today's prices, before shipping: a row per style at the tier the whole order reaches, a row
// per extra, and the total. Says when a style is under its minimum, or an item has no price yet.
export function QuoteSummary({
  lines,
  styleOf,
  prices,
  options,
  nameOf,
  currency = "USD",
}: {
  lines: QuoteLine[];
  styleOf: (itemId: string) => string | null;
  prices: PriceList;
  options: QuoteOptions;
  nameOf: (itemId: string) => string;
  // The organization's currency: the price list the order is priced from.
  currency?: Currency;
}) {
  if (!lines.length) return <p className="empty">Add items to see the price.</p>;
  const q = quote(lines, styleOf, prices, options, currency);
  const unpricedItems = [...new Set(lines.filter((l) => !styleOf(l.item_id) || !prices.groups.some((g) => g.id === styleOf(l.item_id))).map((l) => nameOf(l.item_id)))];
  return <QuoteTable q={q} unpriced={unpricedItems.length > 0 && <p className="notice">We'll confirm the price of {unpricedItems.join(", ")}.</p>} />;
}

// A quote as a table: a row per style and per extra, and the total before shipping, with the notes that go with it.
// `unpriced` says what isn't priced, when some of it isn't.
export function QuoteTable({ q, unpriced, note = true }: { q: Quote; unpriced?: ReactNode; note?: boolean }) {
  const short = q.styles.filter((s) => s.below_minimum);
  const cur = asCurrency(q.currency);
  const money = (n: number | null) => (n === null ? "—" : formatMoney(n, cur));
  return (
    <div className="stack">
      <div className="table-wrap">
        <table className="static price-quote">
          <thead>
            <tr>
              <th>Style</th>
              <th className="num">Pieces</th>
              <th className="num">Per piece</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {q.styles.map((s) => (
              <tr key={s.group.id}>
                <td>{s.group.name}</td>
                <td className="num">{s.pieces}</td>
                <td className="num">{money(s.unit_price)}</td>
                <td className="num">{money(s.total)}</td>
              </tr>
            ))}
            {q.extras.map((e) => (
              <tr key={e.code}>
                <td>{e.style ? `${e.style}: ${e.label}` : e.label}</td>
                <td className="num">{e.per_order ? "" : e.pieces}</td>
                <td className="num">{e.per_order ? "Per order" : money(e.unit_price)}</td>
                <td className="num">{money(e.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total before shipping</td>
              <td className="num">{q.pieces}</td>
              <td />
              <td className="num">{money(q.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {note && (
        <p className="muted small">
          Prices per piece depend on the number of pieces in the whole order ({q.pieces}), in {cur === "HKD" ? "Hong Kong dollars" : "US dollars"}. Shipping is added once it's known: it
          depends on the weight and where it goes.
        </p>
      )}
      {short.length > 0 && (
        <p className="notice">
          The minimum is{" "}
          {short.map((s, n) => (
            <span key={s.group.id}>
              {n > 0 && (n === short.length - 1 ? " and " : ", ")}
              {s.group.min_quantity} pieces of {s.group.name} ({s.pieces} so far)
            </span>
          ))}
          .
        </p>
      )}
      {q.unpriced_pieces === 0 && q.total === null && (
        <p className="notice">We&apos;ll confirm the price: part of it isn&apos;t in the {cur === "HKD" ? "HKD " : ""}price list yet.</p>
      )}
      {unpriced ?? (q.unpriced_pieces > 0 && <p className="notice">{q.unpriced_pieces} pieces have no price yet: their items have no style.</p>)}
    </div>
  );
}
