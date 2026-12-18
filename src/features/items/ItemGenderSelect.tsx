import { useState, type Ref } from "react";
import { genderLabel, genderOrder } from "../prices/pricing";

// One item in one gender (its code), as a picker needs it. style: its style's name (Racer Jerseys, Hats…), and
// stylePosition the style's place in the styles' order, to pick the style first.
export type PickItem = { id: string; gender: string; catalogId: string; itemName: string; style?: string; stylePosition?: number };

// Picks an item, then its gender (see the styles_items_genders migration): value is the chosen item-and-gender's id,
// or "" until both are chosen. An item that comes in one gender only has it chosen straight away. Items are listed in
// the order given, each once. When the items have styles, a Style list comes first, and the Item list shows only the
// chosen style's items.
export function ItemGenderSelect({
  items,
  value,
  onChange,
  name,
  required,
  selectRef,
}: {
  items: PickItem[];
  value: string;
  onChange: (id: string) => void;
  name?: string;
  required?: boolean;
  selectRef?: Ref<HTMLSelectElement>;
}) {
  const [picked, setPicked] = useState("");
  const [pickedStyle, setPickedStyle] = useState("");
  const catalogId = items.find((i) => i.id === value)?.catalogId ?? picked;
  const position = (i: PickItem) => i.stylePosition ?? Number.MAX_SAFE_INTEGER;
  const catalogs = items
    .filter((i, n) => items.findIndex((j) => j.catalogId === i.catalogId) === n)
    .map((i, n) => ({ i, n }))
    .sort((a, b) => position(a.i) - position(b.i) || (a.i.style ?? "").localeCompare(b.i.style ?? "") || a.n - b.n)
    .map(({ i }) => i);
  const styles = [...new Set(catalogs.map((i) => i.style).filter((s): s is string => !!s))];
  const grouped = styles.length > 0;
  // The chosen item's style, or the style chosen before an item.
  const style = catalogs.find((i) => i.catalogId === catalogId)?.style ?? pickedStyle;
  const shown = grouped ? catalogs.filter((i) => i.style === style) : catalogs;
  const genders = items.filter((i) => i.catalogId === catalogId).sort((a, b) => genderOrder(a.gender) - genderOrder(b.gender));

  function choose(c: string) {
    setPicked(c);
    const own = items.filter((i) => i.catalogId === c);
    onChange(own.length === 1 ? own[0].id : "");
  }

  return (
    <>
      {grouped && (
        <select
          aria-label="Style"
          className="style-select"
          required={required}
          value={style}
          onChange={(e) => {
            setPickedStyle(e.target.value);
            // An item of another style is no longer chosen.
            if (catalogId) choose("");
          }}
        >
          <option value="">Choose a style…</option>
          {styles.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      )}
      <select
        ref={selectRef}
        aria-label="Item"
        className="item-select"
        required={required}
        value={catalogId}
        disabled={grouped && !style}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="">Choose an item…</option>
        {shown.map((i) => (
          <option key={i.catalogId} value={i.catalogId}>
            {i.itemName}
          </option>
        ))}
      </select>
      <select name={name} aria-label="Gender" required={required} value={value} disabled={!catalogId} onChange={(e) => onChange(e.target.value)}>
        <option value="">Gender</option>
        {genders.map((g) => (
          <option key={g.id} value={g.id}>
            {genderLabel(g.gender)}
          </option>
        ))}
      </select>
    </>
  );
}
