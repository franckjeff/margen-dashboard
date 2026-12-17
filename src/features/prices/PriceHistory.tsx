import { useState } from "react";
import { Count, DateTime } from "../../components/ui";
import { PRICE_HISTORY_LIMIT, usePriceHistory, type PriceEvent } from "../../data/queries";
import { formatMoney } from "./pricing";

// The fields the price_events trigger records for each kind of change, in the order they're listed.
const FIELDS: Record<string, Record<string, string>> = {
  style: { name: "Name", min_quantity: "Minimum" },
  tier: { min_quantity: "From", unit_price: "Price per piece", unit_price_hkd: "Price per piece (HKD)" },
  extra: { label: "Name", unit_price: "Price per piece", unit_price_hkd: "Price per piece (HKD)" },
  item: { style: "Price group" },
};

const TITLES: Record<string, Record<string, string>> = {
  style: { created: "Price group added", updated: "Price group changed", deleted: "Price group deleted" },
  tier: { created: "Price added", updated: "Price changed", deleted: "Price removed" },
  extra: { created: "Extra added", updated: "Extra changed", deleted: "Extra deleted" },
  item: { created: "Item's price group set", updated: "Item's price group changed", deleted: "Item's price group removed" },
};

export const historyTitle = (e: Pick<PriceEvent, "kind" | "action" | "subject">) => `${TITLES[e.kind]?.[e.action] ?? e.action}: ${e.subject}`;

export function priceValue(field: string, value: unknown): string {
  if (value == null || value === "") return "None";
  if (field === "unit_price") return formatMoney(Number(value));
  if (field === "unit_price_hkd") return formatMoney(Number(value), "HKD");
  if (field === "min_quantity") return `${value} pieces`;
  return String(value);
}

const Arrow = () => <span className="muted">→</span>;
const PAGE = 25;

// Every change to the prices, newest first, with who made it: prices, ranges, styles, extras and items' styles.
// Written by database triggers, so changes made outside this page show too ("System" when no one was signed in).
export function PriceHistory() {
  const events = usePriceHistory();
  const [shown, setShown] = useState(PAGE);
  const all = events.data ?? [];
  return (
    <>
      <h2>
        History <Count n={all.length} />
      </h2>
      {events.isError ? (
        <p className="muted">The history couldn't load.</p>
      ) : all.length ? (
        <>
          <ol className="notes-list">
            {all.slice(0, shown).map((e) => {
              const labels = FIELDS[e.kind] ?? {};
              const fields = Object.keys(labels).filter((field) => field in e.changes);
              return (
                <li key={e.id} className="note audit-event">
                  <div className="note-meta">
                    <DateTime value={e.changed_at} />
                    <span className="note-author">{e.changed_by_name ?? e.author?.email ?? "System"}</span>
                  </div>
                  <p className="note-body strong">{historyTitle(e)}</p>
                  {fields.length > 0 && (
                    <ul className="audit-changes">
                      {fields.map((field) => {
                        const { from, to } = e.changes[field];
                        return (
                          <li key={field}>
                            <span className="muted">{labels[field]}:</span>{" "}
                            {e.action === "created" ? (
                              priceValue(field, to)
                            ) : e.action === "deleted" ? (
                              priceValue(field, from)
                            ) : (
                              <>
                                {priceValue(field, from)} <Arrow /> {priceValue(field, to)}
                              </>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
          {all.length > shown && (
            <button type="button" onClick={() => setShown((n) => n + PAGE)}>
              Show more
            </button>
          )}
          {all.length >= PRICE_HISTORY_LIMIT && shown >= all.length && (
            <p className="muted small">Only the latest {PRICE_HISTORY_LIMIT} changes are shown.</p>
          )}
        </>
      ) : (
        <p className="empty">{events.isPending ? "Loading…" : "No changes recorded yet. Every change to the prices from now on shows here."}</p>
      )}
    </>
  );
}
