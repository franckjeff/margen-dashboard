import { formatMoney, priceIn, type AddonName, type Currency, type StyleAddon } from "./pricing";

// The add-ons to tick for an order, under each style's name (see the style_addons migration). A ticked add-on is
// charged on that style's pieces only; one charged on named pieces (the name print) can't be ticked, so it's said in
// words. styleIds: only these styles' add-ons, e.g. those in the order so far; leave it out for every style's.
// Controlled with chosen and onChange, or, in a form read with FormData, each tick is an "addon_ids" value.
// Prices show when the add-ons have them (admins and clubs).
export function AddonPicker({
  addons,
  styleIds,
  chosen,
  onChange,
  defaultChosen,
  currency = "USD",
  emptyText = "No add-ons for the styles in this order.",
}: {
  addons: (AddonName | (StyleAddon & { style: string }))[];
  styleIds?: string[];
  chosen?: string[];
  onChange?: (ids: string[]) => void;
  defaultChosen?: string[];
  currency?: Currency;
  emptyText?: string;
}) {
  const shown = addons.filter((a) => !styleIds || styleIds.includes(a.style_id));
  const styles = [...new Map(shown.map((a) => [a.style_id, a.style])).entries()];
  const price = (a: (typeof addons)[number]) => {
    const amount = "unit_price" in a ? priceIn(a, currency) : null;
    if (amount === null) return "";
    const per = a.charge === "order" ? "per order" : a.charge === "named" ? "a named piece" : "a piece";
    return ` (+${formatMoney(amount, currency)} ${per})`;
  };
  if (!styles.length) return <p className="muted small">{emptyText}</p>;
  return (
    <div className="stack addon-picker">
      {styles.map(([styleId, styleName]) => (
        <fieldset key={styleId} className="addon-style">
          <legend>{styleName}</legend>
          <div className="field-row">
            {shown
              .filter((a) => a.style_id === styleId && a.charge !== "named")
              .map((a) => (
                <label key={a.id} className="check">
                  <input
                    type="checkbox"
                    name="addon_ids"
                    value={a.id}
                    {...(chosen
                      ? {
                          checked: chosen.includes(a.id),
                          onChange: (e) => onChange?.(e.target.checked ? [...chosen, a.id] : chosen.filter((id) => id !== a.id)),
                        }
                      : { defaultChecked: defaultChosen?.includes(a.id) ?? false })}
                  />
                  {a.label}
                  {price(a)}
                </label>
              ))}
          </div>
          {shown
            .filter((a) => a.style_id === styleId && a.charge === "named")
            .map((a) => (
              <p key={a.id} className="muted small">
                {a.label}
                {price(a)}: added to every {styleName} piece with a custom name.
              </p>
            ))}
        </fieldset>
      ))}
    </div>
  );
}
