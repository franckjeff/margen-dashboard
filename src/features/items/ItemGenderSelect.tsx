import { useState, type Ref } from "react";
import { genderLabel, genderOrder } from "../prices/pricing";

// One item in one gender (its code), as a picker needs it.
export type PickItem = { id: string; gender: string; catalogId: string; itemName: string };

// Picks an item, then its gender (see the styles_items_genders migration): value is the chosen item-and-gender's id,
// or "" until both are chosen. An item that comes in one gender only has it chosen straight away. Items are listed in
// the order given, each once.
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
  const catalogId = items.find((i) => i.id === value)?.catalogId ?? picked;
  const catalogs = items.filter((i, n) => items.findIndex((j) => j.catalogId === i.catalogId) === n);
  const genders = items.filter((i) => i.catalogId === catalogId).sort((a, b) => genderOrder(a.gender) - genderOrder(b.gender));
  return (
    <>
      <select
        ref={selectRef}
        aria-label="Item"
        required={required}
        value={catalogId}
        onChange={(e) => {
          const c = e.target.value;
          setPicked(c);
          const own = items.filter((i) => i.catalogId === c);
          onChange(own.length === 1 ? own[0].id : "");
        }}
      >
        <option value="">Choose an item…</option>
        {catalogs.map((i) => (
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
