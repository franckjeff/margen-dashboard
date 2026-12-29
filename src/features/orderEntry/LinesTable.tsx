import { SIZES } from "../../lib/constants";
import { ItemThumb } from "../items/ItemImage";
import { byCustomName } from "../orders/lines";
import type { EntryItem, EntryLine } from "./orderTemplate";

// The items added to the order form so far, by item, size and name.
export function LinesTable({ lines, items, nameOf, onRemove }: { lines: EntryLine[]; items: EntryItem[]; nameOf: (id: string) => string; onRemove: (line: EntryLine) => void }) {
  const sorted = [...lines].sort(
    (a, b) => nameOf(a.item_id).localeCompare(nameOf(b.item_id)) || SIZES.indexOf(a.size) - SIZES.indexOf(b.size) || byCustomName(a, b),
  );
  const pieces = lines.reduce((sum, l) => sum + l.quantity, 0);
  return (
    <div className="table-wrap">
      <table className="static">
        <thead>
          <tr>
            <th>Item</th>
            <th>Size</th>
            <th className="num">Qty</th>
            <th>Custom name</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {sorted.map((l) => (
            <tr key={`${l.item_id}-${l.size}-${l.custom_name ?? ""}`}>
              <td>
                <span className="with-thumb">
                  <ItemThumb imageId={items.find((i) => i.id === l.item_id)?.image_id} name={nameOf(l.item_id)} />
                  {nameOf(l.item_id)}
                </span>
              </td>
              <td>{l.size}</td>
              <td className="num">{l.quantity}</td>
              <td>{l.custom_name ?? ""}</td>
              <td className="num">
                <button
                  type="button"
                  className="ghost small"
                  aria-label={`Remove ${nameOf(l.item_id)} size ${l.size}${l.custom_name ? ` ${l.custom_name}` : ""}`}
                  onClick={() => onRemove(l)}
                >
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>Total</td>
            <td className="num">{pieces}</td>
            <td />
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
