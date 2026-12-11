import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { QueryGate } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import { useItems, usePrices, type Item } from "../../data/queries";
import { plural } from "../../lib/format";
import { supabase, unwrap } from "../../lib/supabase";
import { PriceHistory } from "./PriceHistory";
import { formatMoney, tierRange, type PriceExtra, type PriceGroup, type PriceList } from "./pricing";

// The price table for custom orders (admins only): a price per piece for each style and quantity tier, the extras,
// and the styles with their minimum quantity. Every value is saved when its box is left, like an order's lines.
// The tier is picked by the quantity of the whole order (see pricing.ts); clubs see the result as a quote when
// they order.
export function PricesPage() {
  const prices = usePrices();
  const items = useItems();
  return (
    <>
      <div className="page-head">
        <div className="title-block">
          <h1>Prices</h1>
          <p className="muted">
            In US dollars, per piece. The quantity tier is picked by the number of pieces in the whole order, all styles together. Shipping is added
            later, once it's known.
          </p>
        </div>
      </div>
      <QueryGate queries={[prices, items]}>
        {() => (
          <div className="detail-grid stacked titles-outside">
            <section className="card section">
              <TierTable prices={prices.data!} />
            </section>
            <section className="card section">
              <ExtrasTable extras={prices.data!.extras} />
            </section>
            <section className="card section">
              <StylesTable groups={prices.data!.groups} items={items.data!} />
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

// A money amount typed in a box: a number of dollars with up to 2 decimals, or null.
const parseMoney = (text: string) => (/^\d{1,7}(\.\d{1,2})?$/.test(text.trim()) ? Number(text.trim()) : null);
const parseCount = (text: string) => (/^\d{1,5}$/.test(text.trim()) && Number(text) >= 1 ? Number(text) : null);

// A box saved when it's left (or Enter is pressed); a value that isn't valid puts the saved one back, with a message.
function SavedInput({
  value,
  label,
  parse,
  rule,
  save,
  className,
  disabled,
}: {
  value: string;
  label: string;
  parse: (text: string) => unknown;
  rule: string;
  save: (text: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  const { notify } = useNotice();
  return (
    <input
      // Remounts with the saved value whenever it changes.
      key={value}
      className={className}
      defaultValue={value}
      aria-label={label}
      disabled={disabled}
      inputMode={className?.includes("qty") ? "decimal" : undefined}
      onBlur={(event) => {
        const text = event.target.value.trim();
        if (text === value) return;
        if (parse(text) === null) {
          event.target.value = value;
          return notify("error", rule);
        }
        save(text);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

const MONEY_RULE = "Enter a price in dollars, like 27 or 27.50.";
const COUNT_RULE = "Enter a whole number of pieces from 1 to 99999.";

// One row per tier (the quantities it starts at, across every style), one column per style: like the printed table.
function TierTable({ prices }: { prices: PriceList }) {
  const ask = useConfirm();
  const { notify } = useNotice();
  const { groups, tiers } = prices;
  const starts = [...new Set(tiers.map((t) => t.min_quantity))].sort((a, b) => a - b);
  const tierOf = (group: PriceGroup, start: number) => tiers.find((t) => t.price_group_id === group.id && t.min_quantity === start);
  // A row's range, from the tiers of any style that has it.
  const rangeOf = (start: number) => {
    const any = tiers.find((t) => t.min_quantity === start)!;
    return tierRange(tiers, any);
  };

  const setPrice = useDbAction({
    tables: ["price_tiers"],
    run: async ({ group, start, price }: { group: PriceGroup; start: number; price: number }) => {
      const tier = tierOf(group, start);
      if (tier)
        expectRows(
          unwrap(await supabase.from("price_tiers").update({ unit_price: price }).eq("id", tier.id).select("id")),
          "The price wasn't saved. You may not have permission.",
        );
      else
        unwrap(
          await supabase.from("price_tiers").insert({
            price_group_id: group.id,
            min_quantity: start,
            unit_price: price,
          }),
        );
    },
    success: ({ group, start, price }) => `${group.name}, from ${start} pieces: ${formatMoney(price)}.`,
    failure: () => "Couldn't save the price",
  });
  const moveTier = useDbAction({
    tables: ["price_tiers"],
    run: async ({ from, to }: { from: number; to: number }) =>
      expectRows(
        unwrap(await supabase.from("price_tiers").update({ min_quantity: to }).eq("min_quantity", from).select("id")),
        "The tier wasn't changed.",
      ),
    success: ({ to }) => `The tier now starts at ${to} pieces.`,
    failure: () => "Couldn't change the tier",
  });
  const removeTier = useDbAction({
    tables: ["price_tiers"],
    run: async (start: number) =>
      expectRows(unwrap(await supabase.from("price_tiers").delete().eq("min_quantity", start).select("id")), "The tier wasn't removed."),
    success: (start) => `Removed the tier from ${start} pieces.`,
    failure: () => "Couldn't remove the tier",
  });
  // A new tier starts with each style's price at that quantity today, to change from there.
  const addTier = useDbAction({
    tables: ["price_tiers"],
    run: async (start: number) => {
      const rows = groups.flatMap((g) => {
        const own = tiers.filter((t) => t.price_group_id === g.id && t.min_quantity <= start).sort((a, b) => a.min_quantity - b.min_quantity);
        const current = own.at(-1) ?? tiers.find((t) => t.price_group_id === g.id);
        return current
          ? [
              {
                price_group_id: g.id,
                min_quantity: start,
                unit_price: current.unit_price,
              },
            ]
          : [];
      });
      if (!rows.length) throw new Error("Add a style first.");
      unwrap(await supabase.from("price_tiers").insert(rows));
    },
    success: (start) => `Added a tier from ${start} pieces, with today's prices to change.`,
    failure: () => "Couldn't add the tier",
  });
  const [newStart, setNewStart] = useState("");

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    const start = parseCount(newStart);
    if (start === null) return notify("error", COUNT_RULE);
    if (starts.includes(start)) return notify("error", `There's already a tier from ${start} pieces.`);
    addTier.mutate(start, { onSuccess: () => setNewStart("") });
  };

  return (
    <>
      <h2>Price per piece</h2>
      {groups.length ? (
        <div className="table-wrap">
          <table className="static price-table">
            <thead>
              <tr>
                <th title="Pieces in the whole order, all styles together">From</th>
                {groups.map((g) => (
                  <th key={g.id} className="num">
                    {g.name}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {starts.map((start) => (
                <tr key={start}>
                  <td className="tier-start">
                    <SavedInput
                      value={String(start)}
                      label={`First quantity of the tier from ${start} pieces`}
                      className="qty"
                      parse={parseCount}
                      rule={COUNT_RULE}
                      disabled={moveTier.isPending}
                      save={(text) => {
                        const to = Number(text);
                        if (starts.includes(to)) return notify("error", `There's already a tier from ${to} pieces.`);
                        moveTier.mutate({ from: start, to });
                      }}
                    />
                    <span className="muted small">{rangeOf(start)}</span>
                  </td>
                  {groups.map((g) => {
                    const tier = tierOf(g, start);
                    return (
                      <td key={g.id} className="num">
                        <SavedInput
                          value={tier ? String(tier.unit_price) : ""}
                          label={`${g.name}, price per piece from ${start} pieces`}
                          className="qty"
                          parse={parseMoney}
                          rule={MONEY_RULE}
                          disabled={setPrice.isPending}
                          save={(text) =>
                            setPrice.mutate({
                              group: g,
                              start,
                              price: Number(text),
                            })
                          }
                        />
                      </td>
                    );
                  })}
                  <td className="num">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove the tier from ${start} pieces`}
                      title="Remove this tier"
                      disabled={removeTier.isPending || starts.length === 1}
                      onClick={async () => (await ask(`Remove the tier from ${start} pieces, for every style?`)) && removeTier.mutate(start)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">Add a style below, then its prices here.</p>
      )}
      <form className="line-form" onSubmit={onAdd}>
        <input
          type="number"
          className="qty"
          min={1}
          step={1}
          placeholder="From"
          aria-label="New tier starts at this many pieces"
          value={newStart}
          onChange={(e) => setNewStart(e.target.value)}
        />
        <button type="submit" disabled={addTier.isPending || !groups.length}>
          Add tier
        </button>
      </form>
    </>
  );
}

function ExtrasTable({ extras }: { extras: PriceExtra[] }) {
  const save = useDbAction({
    tables: ["price_extras"],
    run: async ({ extra, row }: { extra: PriceExtra; row: { label?: string; unit_price?: number } }) =>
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
              <th className="num">Price</th>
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
                <td className="num">
                  <SavedInput
                    value={String(e.unit_price)}
                    label={`${e.label}, price ${e.per_order ? "per order" : "per piece"}`}
                    className="qty"
                    parse={parseMoney}
                    rule={MONEY_RULE}
                    save={(text) =>
                      save.mutate({
                        extra: e,
                        row: { unit_price: Number(text) },
                      })
                    }
                  />
                  <span className="muted small"> {e.per_order ? "per order" : "a piece"}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// The styles, their minimum per order, and the items priced by each (set on each item's page).
function StylesTable({ groups, items }: { groups: PriceGroup[]; items: Item[] }) {
  const ask = useConfirm();
  const [name, setName] = useState("");
  const save = useDbAction({
    tables: ["price_groups"],
    run: async ({ group, row }: { group: PriceGroup; row: { name?: string; min_quantity?: number } }) =>
      expectRows(
        unwrap(await supabase.from("price_groups").update(row).eq("id", group.id).select("id")),
        "The style wasn't saved. You may not have permission.",
      ),
    success: ({ group, row }) => `Saved ${row.name ?? group.name}.`,
    failure: ({ group }) => `Couldn't save ${group.name}`,
  });
  const add = useDbAction({
    tables: ["price_groups"],
    run: async (newName: string) => unwrap(await supabase.from("price_groups").insert({ name: newName })),
    success: (newName) => `Added ${newName}. Enter its prices above, and choose it on its items' pages.`,
    failure: (newName) => `Couldn't add ${newName}`,
  });
  const remove = useDbAction({
    tables: ["price_groups"],
    run: async (group: PriceGroup) =>
      expectRows(unwrap(await supabase.from("price_groups").delete().eq("id", group.id).select("id")), `${group.name} wasn't deleted.`),
    success: (group) => `Deleted ${group.name}.`,
    failure: (group) => `Couldn't delete ${group.name}`,
  });
  // Swaps a style with the one before or after it (their positions), moving its column on the price grid.
  const move = useDbAction({
    tables: ["price_groups"],
    run: async ({ group, other }: { group: PriceGroup; other: PriceGroup; label: string }) => {
      const [a, b] = [
        group.position,
        other.position === group.position ? group.position + (groups.indexOf(other) > groups.indexOf(group) ? 1 : -1) : other.position,
      ];
      expectRows(unwrap(await supabase.from("price_groups").update({ position: b }).eq("id", group.id).select("id")), "The style wasn't moved.");
      expectRows(unwrap(await supabase.from("price_groups").update({ position: a }).eq("id", other.id).select("id")), "The style wasn't moved.");
    },
    success: ({ label }) => label,
    failure: ({ group }) => `Couldn't move ${group.name}`,
  });
  const itemsOf = (group: PriceGroup) => items.filter((i) => i.price_group_id === group.id);
  const without = items.filter((i) => !i.price_group_id);

  return (
    <>
      <h2>Styles</h2>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Style</th>
              <th className="num">Minimum per order</th>
              <th>Items</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {groups.map((g, n) => (
              <tr key={g.id}>
                <td>
                  <div className="style-name">
                    <span className="move-buttons">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Move ${g.name} left on the price grid`}
                        title="Move left (earlier)"
                        disabled={n === 0 || move.isPending}
                        onClick={() =>
                          move.mutate({
                            group: g,
                            other: groups[n - 1],
                            label: `${g.name} now comes before ${groups[n - 1].name}.`,
                          })
                        }
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Move ${g.name} right on the price grid`}
                        title="Move right (later)"
                        disabled={n === groups.length - 1 || move.isPending}
                        onClick={() =>
                          move.mutate({
                            group: g,
                            other: groups[n + 1],
                            label: `${g.name} now comes after ${groups[n + 1].name}.`,
                          })
                        }
                      >
                        ↓
                      </button>
                    </span>
                    <SavedInput
                      value={g.name}
                      label={`Name of the ${g.name} style`}
                      className="custom-name"
                      parse={(text) => (text ? text : null)}
                      rule="The style needs a name."
                      save={(text) => save.mutate({ group: g, row: { name: text } })}
                    />
                  </div>
                </td>
                <td className="num">
                  <SavedInput
                    value={String(g.min_quantity)}
                    label={`${g.name}, minimum pieces per order`}
                    className="qty"
                    parse={parseCount}
                    rule={COUNT_RULE}
                    save={(text) =>
                      save.mutate({
                        group: g,
                        row: { min_quantity: Number(text) },
                      })
                    }
                  />
                </td>
                <td>
                  {itemsOf(g).map((i, n) => (
                    <span key={i.id}>
                      {n > 0 && ", "}
                      <Link to={`/items/${i.id}`}>{i.name}</Link>
                    </span>
                  ))}
                  {!itemsOf(g).length && <span className="muted">None yet: choose the style on an item's page.</span>}
                </td>
                <td className="num">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Delete the ${g.name} style`}
                    title="Delete this style"
                    disabled={remove.isPending}
                    onClick={async () =>
                      (await ask(
                        `Delete the ${g.name} style and its prices?${itemsOf(g).length ? ` Its ${plural(itemsOf(g).length, "item")} will have no price until given another style.` : ""}`,
                      )) && remove.mutate(g)
                    }
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {without.length > 0 && (
        <p className="notice">
          No style yet, so not priced:{" "}
          {without.map((i, n) => (
            <span key={i.id}>
              {n > 0 && ", "}
              <Link to={`/items/${i.id}/edit`}>{i.name}</Link>
            </span>
          ))}
          .
        </p>
      )}
      <form
        className="line-form"
        onSubmit={(event) => {
          event.preventDefault();
          const newName = name.trim();
          if (!newName) return;
          add.mutate(newName, { onSuccess: () => setName("") });
        }}
      >
        <input
          className="custom-name"
          placeholder="New style, e.g. Shorts"
          aria-label="New style"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={add.isPending || !name.trim()}>
          Add style
        </button>
      </form>
    </>
  );
}
