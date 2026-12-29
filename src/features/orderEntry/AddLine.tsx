import { type KeyboardEvent, useState } from "react";
import { Optional, SizeSelect } from "../../components/ui";
import { sizesOf } from "../../lib/constants";
import { ItemGenderSelect } from "../items/ItemGenderSelect";
import { ItemThumb } from "../items/ItemImage";
import { CUSTOM_NAME_MAX, cleanCustomName } from "../orders/lines";
import { type EntryItem, type EntryLine, MAX_QUANTITY } from "./orderTemplate";

// Adds an item to the order form: one box at a time, the style, then the item, then the rest.
export function AddLine({
  items,
  takesNames,
  onStyle,
  onAdd,
  onError,
}: {
  items: EntryItem[];
  // Whether an item's style prints names: only then can its lines have a custom name.
  takesNames: (item?: EntryItem) => boolean;
  onStyle: (style: string) => void;
  onAdd: (line: EntryLine) => void;
  onError: (message: string) => void;
}) {
  const [itemId, setItemId] = useState("");
  const [size, setSize] = useState("");
  const [quantity, setQuantity] = useState("");
  const [customName, setCustomName] = useState("");
  const chosen = items.find((i) => i.id === itemId);
  const chosenImage = chosen?.image_id;
  const chosenTakesNames = takesNames(chosen);

  function addLine() {
    const n = Number(quantity);
    if (!itemId || !size) return onError("Choose an item, its gender and a size.");
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUANTITY) return onError(`Enter a quantity from 1 to ${MAX_QUANTITY}.`);
    onAdd({ item_id: itemId, size, custom_name: chosenTakesNames ? cleanCustomName(customName) : null, quantity: n });
    setQuantity("");
    setSize("");
    setCustomName("");
  }

  // Enter adds the line rather than sending the whole order.
  function addOnEnter(event: KeyboardEvent) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    addLine();
  }

  return (
    <div className="line-form stepped" role="group" aria-label="Add an item">
      <ItemGenderSelect
        items={items.map((i) => ({ id: i.id, gender: i.gender ?? "unisex", catalogId: i.catalog_item_id ?? i.id, itemName: i.item_name ?? i.name, style: i.style_name, stylePosition: i.style_position }))}
        value={itemId}
        // A new item starts with no size (a One Size item fills its own in).
        onChange={(id) => {
          setItemId(id);
          setSize("");
        }}
        stepped
        onStyle={onStyle}
      />
      {/* The chosen item's front image, if it has one, so clubs see what they're ordering. */}
      {chosenImage && <ItemThumb imageId={chosenImage} name="the chosen item" />}
      {itemId && (
        <>
          <label className="narrow">
            Size
            <SizeSelect sizes={sizesOf(chosen?.style_sizes)} value={size} onChange={setSize} />
          </label>
          <label className="narrow">
            Quantity
            <input
              type="number"
              className="qty"
              min={1}
              max={MAX_QUANTITY}
              step={1}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              onKeyDown={addOnEnter}
            />
          </label>
          {chosenTakesNames && (
            <label>
              <Optional>Custom name</Optional>
              <input
                className="custom-name"
                maxLength={CUSTOM_NAME_MAX}
                autoComplete="off"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                onKeyDown={addOnEnter}
              />
            </label>
          )}
          <button type="button" onClick={addLine}>
            Add item
          </button>
        </>
      )}
    </div>
  );
}
