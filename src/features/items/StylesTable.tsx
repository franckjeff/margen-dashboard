import { useState } from "react";
import { Link } from "react-router";
import { useConfirm } from "../../components/Confirm";
import { expectRows, useDbAction } from "../../data/mutations";
import { plural } from "../../lib/format";
import { ADULT_SIZES, JUNIOR_SIZES, ONE_SIZE, SIZES, WAIST_SIZES } from "../../lib/constants";
import { supabase, unwrap } from "../../lib/supabase";
import { SavedInput } from "../prices/SavedInput";
import type { PriceGroup, PriceList, Style } from "../prices/pricing";

// The styles: their order, name and minimum per order (where their first price tier starts), and their price groups with the items in each (an item's
// style and group are chosen on its page).
export function StylesTable({ prices }: { prices: PriceList }) {
  const ask = useConfirm();
  const [name, setName] = useState("");
  const { styles, groups, items } = prices;
  const save = useDbAction({
    tables: ["styles"],
    run: async ({ style, row }: { style: Style; row: { name?: string; sizes?: string[]; label?: string } }) =>
      expectRows(
        unwrap(await supabase.from("styles").update({ name: row.name, sizes: row.sizes }).eq("id", style.id).select("id")),
        "The style wasn't saved. You may not have permission.",
      ),
    success: ({ style, row }) => row.label ?? `Saved ${row.name ?? style.name}.`,
    failure: ({ style }) => `Couldn't save ${style.name}`,
  });
  const add = useDbAction({
    tables: ["styles"],
    run: async (newName: string) => unwrap(await supabase.from("styles").insert({ name: newName })),
    success: (newName) => `Added ${newName}. Add its price groups, then choose it on its items.`,
    failure: (newName) => `Couldn't add ${newName}`,
  });
  const remove = useDbAction({
    tables: ["styles"],
    run: async (style: Style) =>
      expectRows(unwrap(await supabase.from("styles").delete().eq("id", style.id).select("id")), `${style.name} wasn't deleted.`),
    success: (style) => `Deleted ${style.name}.`,
    failure: (style) => `Couldn't delete ${style.name}`,
  });
  // Swaps a style with the one before or after it (their positions).
  const move = useDbAction({
    tables: ["styles"],
    run: async ({ style, other }: { style: Style; other: Style; label: string }) => {
      const [a, b] = [
        style.position,
        other.position === style.position ? style.position + (styles.indexOf(other) > styles.indexOf(style) ? 1 : -1) : other.position,
      ];
      expectRows(unwrap(await supabase.from("styles").update({ position: b }).eq("id", style.id).select("id")), "The style wasn't moved.");
      expectRows(unwrap(await supabase.from("styles").update({ position: a }).eq("id", other.id).select("id")), "The style wasn't moved.");
    },
    success: ({ label }) => label,
    failure: ({ style }) => `Couldn't move ${style.name}`,
  });
  // The database names and numbers a new group (the next number in its style).
  const addGroup = useDbAction({
    tables: ["price_groups"],
    run: async (style: Style) => {
      const next = Math.max(0, ...groups.filter((g) => g.style_id === style.id).map((g) => g.number)) + 1;
      unwrap(await supabase.from("price_groups").insert({ style_id: style.id, number: next, name: `${style.name} · Group ${next}` }));
      return next;
    },
    success: (style) => `Added a price group to ${style.name}. Enter its prices on the Prices page, and choose it on its items.`,
    failure: (style) => `Couldn't add a price group to ${style.name}`,
  });
  const removeGroup = useDbAction({
    tables: ["price_groups"],
    run: async (group: PriceGroup) =>
      expectRows(unwrap(await supabase.from("price_groups").delete().eq("id", group.id).select("id")), "The group wasn't deleted."),
    success: (group) => `Deleted ${group.name}.`,
    failure: (group) => `Couldn't delete ${group.name}`,
  });
  const itemsOfGroup = (g: PriceGroup) => items.filter((i) => i.price_group_id === g.id);
  const itemsOfStyle = (st: Style) => items.filter((i) => i.style_id === st.id);
  const without = items.filter((i) => !i.price_group_id);

  return (
    <>
      <h2>Styles and price groups</h2>
      <p className="muted small">
        Every item in a price group costs the same, whatever its gender. A style&apos;s minimum counts all its items together, and is where its first price tier starts. Each item chooses its
        style and group when you edit it; enter each group's prices on the <Link to="/prices">Prices</Link> page.
      </p>
      <div className="table-wrap">
        <table className="static">
          <thead>
            <tr>
              <th>Style</th>
              <th className="num">Minimum per order</th>
              <th>Sizes</th>
              <th>Price groups and items</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {styles.map((st, n) => {
              const own = groups.filter((g) => g.style_id === st.id);
              const styleItems = itemsOfStyle(st);
              return (
                <tr key={st.id}>
                  <td>
                    <div className="style-name">
                      <span className="move-buttons">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Move ${st.name} up`}
                          title="Move up (earlier)"
                          disabled={n === 0 || move.isPending}
                          onClick={() => move.mutate({ style: st, other: styles[n - 1], label: `${st.name} now comes before ${styles[n - 1].name}.` })}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Move ${st.name} down`}
                          title="Move down (later)"
                          disabled={n === styles.length - 1 || move.isPending}
                          onClick={() => move.mutate({ style: st, other: styles[n + 1], label: `${st.name} now comes after ${styles[n + 1].name}.` })}
                        >
                          ↓
                        </button>
                      </span>
                      <SavedInput
                        value={st.name}
                        label={`Name of the ${st.name} style`}
                        className="custom-name"
                        parse={(text) => (text ? text : null)}
                        rule="The style needs a name."
                        save={(text) => save.mutate({ style: st, row: { name: text } })}
                      />
                    </div>
                  </td>
                  <td className="num">
                    {/* Where the style's first price tier starts: changed on the Prices page. */}
                    <Link to="/prices" title="The style's first price tier: change it on the Prices page">
                      {st.min_quantity}
                    </Link>
                  </td>
                  <td>
                    <StyleSizes
                      style={st}
                      disabled={save.isPending}
                      onChange={(sizes, label) => save.mutate({ style: st, row: { sizes, label } })}
                    />
                  </td>
                  <td>
                    <ul className="style-groups">
                      {own.map((g) => (
                        <li key={g.id}>
                          <span className="strong">Group {g.number}:</span>{" "}
                          {itemsOfGroup(g).length ? (
                            itemsOfGroup(g).map((i, k) => (
                              <span key={i.id}>
                                {k > 0 && ", "}
                                <Link to={`/items/${i.id}`}>{i.name}</Link>
                              </span>
                            ))
                          ) : (
                            <span className="muted">no items yet</span>
                          )}{" "}
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Delete ${g.name}`}
                            title="Delete this group and its prices"
                            disabled={removeGroup.isPending}
                            onClick={async () =>
                              (await ask(
                                `Delete ${g.name} and its prices?${itemsOfGroup(g).length ? ` Its ${plural(itemsOfGroup(g).length, "item")} will have no price until given another group.` : ""}`,
                              )) && removeGroup.mutate(g)
                            }
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button type="button" className="small" disabled={addGroup.isPending} onClick={() => addGroup.mutate(st)}>
                      Add price group
                    </button>
                  </td>
                  <td className="num">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete the ${st.name} style`}
                      title={styleItems.length ? `${st.name} has ${plural(styleItems.length, "item")}: move them to another style first.` : "Delete this style"}
                      disabled={remove.isPending || styleItems.length > 0}
                      onClick={async () => (await ask(`Delete the ${st.name} style${own.length ? " and its price groups and prices" : ""}?`)) && remove.mutate(st)}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {without.length > 0 && (
        <p className="notice">
          No price group yet, so not priced:{" "}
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
        <input className="custom-name" placeholder="New style, e.g. Polo Shirts" aria-label="New style" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={add.isPending || !name.trim()}>
          Add style
        </button>
      </form>
    </>
  );
}

// The sizes a style comes in, ticked from the full list in its groups. Order forms offer only these; a style with
// one size (One Size) has it filled in. None ticked: every size.
const SIZE_GROUPS: [string, string[]][] = [
  ["Kids", JUNIOR_SIZES],
  ["Adult", ADULT_SIZES],
  ["Waist", WAIST_SIZES],
  ["", [ONE_SIZE]],
];
function StyleSizes({ style, disabled, onChange }: { style: Style; disabled: boolean; onChange: (sizes: string[], label: string) => void }) {
  const toggle = (size: string, on: boolean) => {
    const next = SIZES.filter((s) => (s === size ? on : style.sizes.includes(s)));
    onChange(next, `${style.name} ${on ? "now comes" : "no longer comes"} in size ${size}.`);
  };
  return (
    <div className="style-sizes">
      {SIZE_GROUPS.map(([group, sizes]) => (
        <div key={group || "one"} className="style-size-group">
          {group && <span className="muted small">{group}</span>}
          {sizes.map((size) => (
            <label key={size} className="size-tick">
              <input
                type="checkbox"
                aria-label={`${style.name} in size ${size}`}
                checked={style.sizes.includes(size)}
                disabled={disabled}
                onChange={(e) => toggle(size, e.target.checked)}
              />
              {size}
            </label>
          ))}
        </div>
      ))}
      {!style.sizes.length && <p className="muted small">None ticked: orders can use every size.</p>}
    </div>
  );
}
