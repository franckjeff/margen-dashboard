import { useState, type FormEvent } from "react";
import { useConfirm } from "../../components/Confirm";
import { useNotice } from "../../components/Notice";
import { expectRows, useDbAction } from "../../data/mutations";
import { supabase, unwrap } from "../../lib/supabase";
import { MONEY_RULE, SavedInput, parseMoney } from "./SavedInput";
import { ADDON_CHARGES, CURRENCIES, priceIn, type AddonCharge, type Currency, type Style, type StyleAddon } from "./pricing";

// A style's add-ons on the Prices page, under its prices (see the style_addons migration): each with a name, how it's
// charged and a USD and HK$ price, saved when its box is left. Clubs tick them on Submit an order for the pieces of
// this style; a "named piece" one (the name print) is added to every piece of the style with a custom name.
export function StyleAddons({ style, addons }: { style: Style; addons: StyleAddon[] }) {
  const ask = useConfirm();
  const { notify } = useNotice();
  const own = addons.filter((a) => a.style_id === style.id).sort((a, b) => a.position - b.position || a.label.localeCompare(b.label));
  const [label, setLabel] = useState("");
  const [charge, setCharge] = useState<AddonCharge>("piece");
  const [price, setPrice] = useState("");

  const save = useDbAction({
    tables: ["style_addons"],
    run: async ({ addon, row }: { addon: StyleAddon; row: Partial<Pick<StyleAddon, "label" | "unit_price" | "unit_price_hkd" | "charge">> }) =>
      expectRows(
        unwrap(await supabase.from("style_addons").update(row).eq("id", addon.id).select("id")),
        "The add-on wasn't saved. You may not have permission.",
      ),
    success: ({ addon, row }) => `${style.name}: saved ${row.label ?? addon.label}.`,
    failure: ({ addon }) => `Couldn't save ${addon.label}`,
  });
  const add = useDbAction({
    tables: ["style_addons"],
    run: async (row: { label: string; charge: AddonCharge; unit_price: number }) =>
      unwrap(
        await supabase
          .from("style_addons")
          .insert({ ...row, style_id: style.id, position: Math.max(0, ...own.map((a) => a.position)) + 1 })
          .select("id"),
      ),
    success: (row) => `${style.name}: added ${row.label}. Type its HK$ price too.`,
    failure: () => "Couldn't add the add-on",
  });
  const remove = useDbAction({
    tables: ["style_addons"],
    run: async (addon: StyleAddon) =>
      expectRows(unwrap(await supabase.from("style_addons").delete().eq("id", addon.id).select("id")), "The add-on wasn't removed."),
    success: (addon) => `${style.name}: removed ${addon.label}.`,
    failure: () => "Couldn't remove the add-on",
  });

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    const name = label.trim();
    if (!name) return notify("error", "The add-on needs a name.");
    const amount = parseMoney(price);
    if (amount === null) return notify("error", MONEY_RULE);
    if (own.some((a) => a.label.toLowerCase() === name.toLowerCase())) return notify("error", `${style.name} already has ${name}.`);
    add.mutate({ label: name, charge, unit_price: Number(amount) }, { onSuccess: () => (setLabel(""), setPrice(""), setCharge("piece")) });
  };
  const per = (c: AddonCharge) => (c === "order" ? "per order" : c === "named" ? "a named piece" : "a piece");

  return (
    <div className="style-addons">
      <h4>{style.name} add-ons</h4>
      {own.length ? (
        <div className="table-wrap">
          <table className="static addon-table">
            <thead>
              <tr>
                <th>Add-on</th>
                <th>Charged</th>
                {CURRENCIES.map((c) => (
                  <th key={c} className="num">
                    Price ({c})
                  </th>
                ))}
                <th>
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {own.map((a) => (
                <tr key={a.id}>
                  <td>
                    <SavedInput
                      value={a.label}
                      label={`Name of the ${style.name} add-on ${a.label}`}
                      className="custom-name"
                      parse={(text) => (text ? text : null)}
                      rule="The add-on needs a name."
                      save={(text) => save.mutate({ addon: a, row: { label: text } })}
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`How ${a.label} is charged`}
                      value={a.charge}
                      disabled={save.isPending}
                      onChange={(e) => save.mutate({ addon: a, row: { charge: e.target.value as AddonCharge } })}
                    >
                      {ADDON_CHARGES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  {CURRENCIES.map((c: Currency) => (
                    <td key={c} className="num">
                      <SavedInput
                        value={priceIn(a, c) === null ? "" : String(priceIn(a, c))}
                        label={`${style.name}: ${a.label}, price ${per(a.charge)}, in ${c}`}
                        className="qty"
                        parse={parseMoney}
                        rule={MONEY_RULE}
                        save={(text) => save.mutate({ addon: a, row: c === "HKD" ? { unit_price_hkd: Number(text) } : { unit_price: Number(text) } })}
                      />
                      <span className="muted small"> {per(a.charge)}</span>
                    </td>
                  ))}
                  <td className="tier-remove">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Remove the ${style.name} add-on ${a.label}`}
                      title="Remove this add-on"
                      disabled={remove.isPending}
                      onClick={async () =>
                        (await ask(
                          `Remove ${a.label} from ${style.name}?\n\nOrders that have it ticked lose it the next time they're priced; prices already worked out keep it.`,
                        )) && remove.mutate(a)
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
      ) : (
        <p className="muted small">No add-ons yet. Add the options clubs can choose for {style.name}, e.g. a fabric or a patch.</p>
      )}
      <form className="line-form" onSubmit={onAdd}>
        <input
          className="custom-name"
          placeholder="Add-on name"
          aria-label={`New ${style.name} add-on name`}
          maxLength={80}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <select aria-label={`How the new ${style.name} add-on is charged`} value={charge} onChange={(e) => setCharge(e.target.value as AddonCharge)}>
          {ADDON_CHARGES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <input
          type="number"
          className="qty"
          min={0}
          step="0.01"
          placeholder="US$"
          aria-label={`New ${style.name} add-on price in USD`}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <button type="submit" disabled={add.isPending}>
          Add add-on
        </button>
      </form>
      {own.length > 0 && own.every((a) => priceIn(a, "HKD") === null) && (
        <p className="muted small">No HK$ prices yet: HKD orders with these add-ons aren&apos;t priced until they&apos;re entered.</p>
      )}
    </div>
  );
}
