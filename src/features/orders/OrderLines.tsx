import { useRef, useState } from "react";
import { Link } from "react-router";
import { useNotice } from "../../components/Notice";
import { Count, Optional, SizeSelect } from "../../components/ui";
import { sizesOf } from "../../lib/constants";
import { expectRows, useDbAction } from "../../data/mutations";
import { useAddonNames, useItems, useOrderLines, usePrices, type Order } from "../../data/queries";
import { ItemThumb } from "../items/ItemImage";
import { ItemGenderSelect } from "../items/ItemGenderSelect";
import { takesNames } from "../prices/pricing";
import { DbError, isDuplicate, supabase, unwrap } from "../../lib/supabase";
import { CUSTOM_NAME_MAX, cleanCustomName, orderLinesOf, parseQuantity, type LineWithItem } from "./lines";
import { useConfirm } from "../../components/Confirm";
import { UploadItems } from "./UploadItems";
import { AddonPicker } from "../prices/AddonPicker";

const QUANTITY_RULE = "The quantity must be a whole number of 1 or more.";

// The same item, size and custom name twice on one order, said plainly; it keeps its database code, so it isn't
// logged as an app error.
const sameLine = (error: unknown) =>
  isDuplicate(error)
    ? new DbError({ message: "The order already has this item in this size with this custom name. Change that line's quantity instead.", code: "23505" })
    : error;
const withName = (name: string | null) => (name ? ` "${name}"` : "");
// Runs a change to the order's lines, with a duplicate line said plainly.
async function saveLine(change: () => Promise<unknown>) {
  try {
    return await change();
  } catch (error) {
    throw sameLine(error);
  }
}

// What the order is made of: one line per item, size and custom name (the name printed on the jersey, if any), with
// its quantity.
// Read-only unless the order is being edited (#/customs/<id>/edit). Factory and club users can't edit (canEdit false).
// canEdit: admins get an Edit button on the section, which opens the lines for changes (Done closes them).
export function OrderLines({ order, canEdit = true }: { order: Order; canEdit?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  // The style chosen for the next item, so its add-ons show straight away.
  const [nextStyle, setNextStyle] = useState("");
  const items = useItems();
  const orderLines = useOrderLines(order.id);
  const lines = orderLinesOf(orderLines.data ?? [], items.data ?? [], order.id);
  const total = lines.reduce((sum, l) => sum + l.quantity, 0);
  const loading = items.isPending || orderLines.isPending;

  const table = lines.length > 0 && (
    <div className={`table-wrap${editing ? " editing" : ""}`}>
      <table className="static">
        <thead>
          <tr>
            <th>Item</th>
            <th>Size</th>
            <th className="num">Qty</th>
            <th>Custom name</th>
            {editing && (
              <th>
                <span className="sr-only">Remove</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id}>
              <td>
                {/* Only admins have the Items page. */}
                <span className="with-thumb">
                  <ItemThumb imageId={l.item.image_id} name={l.item.name} />
                  {canEdit ? (
                    <Link to={`/items/${l.item.catalog_item_id}`} className="strong">
                      {l.item.name}
                    </Link>
                  ) : (
                    <span className="strong">{l.item.name}</span>
                  )}
                </span>
              </td>
              <td>{l.size}</td>
              {editing ? (
                <EditableLine line={l} />
              ) : (
                <>
                  <td className="num">{l.quantity}</td>
                  <td>{l.custom_name ?? ""}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>Total</td>
            <td className="num">{total}</td>
            <td />
            {editing && <td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );

  const empty = loading
    ? "Loading…"
    : editing
      ? "No items on this order yet. Choose a style to add the first one."
      : !canEdit
        ? "No items on this order yet."
      : "No items on this order yet. Click Upload items to read them from a spreadsheet, or Edit to add them one by one.";

  return (
    <>
      <div className="section-head">
        <h2>
          Items {!loading && <Count n={total} />}
        </h2>
        {canEdit && !order.archived_at && (
          <div className="section-actions">
            <button type="button" className="small" onClick={() => setUploading(true)}>
              Upload items
            </button>
            <button type="button" className="small" onClick={() => { setEditing((on) => !on); setNextStyle(""); }}>
              {editing ? "Done" : "Edit"}
            </button>
          </div>
        )}
      </div>
      {table || <p className="empty">{empty}</p>}
      {editing && (
        <>
          <AddLineForm order={order} onStyle={setNextStyle} />
          <OrderAddons order={order} styleIds={[...new Set([...lines.map((l) => l.item.catalog?.style_id), nextStyle].filter((id): id is string => !!id))]} />
          {lines.length > 0 && <p className="muted small">Changes are saved as you make them.</p>}
        </>
      )}
      {uploading && <UploadItems order={order} onClose={() => setUploading(false)} />}
    </>
  );
}

function EditableLine({ line }: { line: LineWithItem }) {
  const ask = useConfirm();
  const { notify } = useNotice();
  const input = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  // A custom name only on styles that print names (or to change or remove one a line already has).
  const prices = usePrices();
  const named = takesNames(prices.data?.addons, line.item.catalog?.style_id) || Boolean(line.custom_name);
  const label = `${line.item.name}, size ${line.size}${line.custom_name ? `, ${line.custom_name}` : ""}`;
  // A failed change puts the saved quantity back in the box.
  const restore = () => {
    if (input.current) input.current.value = String(line.quantity);
  };

  const setQuantity = useDbAction({
    tables: ["order_items"],
    run: async ({ quantity }: { from: number; quantity: number }) =>
      unwrap(await supabase.from("order_items").update({ quantity }).eq("id", line.id)),
    success: ({ from, quantity }) => `Quantity changed from ${from} to ${quantity}.`,
    failure: () => "Couldn't change the quantity",
  });
  const setName = useDbAction({
    tables: ["order_items"],
    run: ({ name }: { name: string | null }) =>
      saveLine(async () => unwrap(await supabase.from("order_items").update({ custom_name: name }).eq("id", line.id))),
    success: ({ name }) => (name ? `Custom name changed to "${name}".` : "Custom name removed."),
    failure: () => "Couldn't change the custom name",
  });
  const remove = useDbAction({
    tables: ["order_items"],
    run: async () =>
      expectRows(
        unwrap(await supabase.from("order_items").delete().eq("id", line.id).select("id")),
        `${line.item.name} wasn't removed. You may not have permission.`,
      ),
    success: () => `Removed ${line.item.name}, size ${line.size}.`,
    failure: () => `Couldn't remove ${line.item.name}`,
  });

  return (
    <>
      <td className="num">
        <input
          ref={input}
          // Remounts with the saved value whenever it changes.
          key={line.quantity}
          type="number"
          className="qty"
          min={1}
          step={1}
          defaultValue={line.quantity}
          disabled={setQuantity.isPending}
          aria-label={`Quantity of ${label}`}
          // Saved when the box is left or Enter is pressed, not on every keystroke.
          onBlur={(event) => {
            const text = event.target.value;
            if (text === String(line.quantity)) return;
            const quantity = parseQuantity(text);
            if (quantity === null) {
              restore();
              return notify("error", `${QUANTITY_RULE} To take an item off the order, use ×.`);
            }
            setQuantity.mutate({ from: line.quantity, quantity }, { onError: restore });
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
      </td>
      <td>
        {named ? (
          <input
            ref={nameInput}
            // Remounts with the saved name whenever it changes.
            key={line.custom_name ?? ""}
            className="custom-name"
            maxLength={CUSTOM_NAME_MAX}
            defaultValue={line.custom_name ?? ""}
            placeholder="None"
            disabled={setName.isPending}
            aria-label={`Custom name of ${label}`}
            // Saved when the box is left or Enter is pressed.
            onBlur={(event) => {
              const name = cleanCustomName(event.target.value);
              if (name === line.custom_name) return;
              setName.mutate(
                { name },
                {
                  onError: () => {
                    if (nameInput.current) nameInput.current.value = line.custom_name ?? "";
                  },
                },
              );
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        ) : (
          <span className="muted" title="This style has no name print">—</span>
        )}
      </td>
      <td className="num">
        <button
          type="button"
          className="icon-btn"
          aria-label={`Remove ${label}`}
          title="Remove from order"
          disabled={remove.isPending}
          onClick={async () => (await ask(`Remove ${line.quantity} × ${label} from this order?`)) && remove.mutate(undefined)}
        >
          ×
        </button>
      </td>
    </>
  );
}

// Adds an item in a size, with a custom name or none, to the order; if the order already has that item, size and
// name, adds to its quantity.
// One box at a time: the style, then the item, then the rest. onStyle gets the chosen style's id, or "".
function AddLineForm({ order, onStyle }: { order: Order; onStyle: (styleId: string) => void }) {
  const items = useItems();
  const orderLines = useOrderLines(order.id);
  // The styles' names, to group the item picker by style.
  const prices = usePrices();
  const styleOf = (id?: string) => {
    const style = prices.data?.styles.find((s) => s.id === id);
    return style ? { style: style.name, stylePosition: style.position } : {};
  };
  const { notify } = useNotice();
  const form = useRef<HTMLFormElement>(null);
  const firstSelect = useRef<HTMLSelectElement>(null);
  const [itemId, setItemId] = useState("");
  const [size, setSize] = useState("");
  // The chosen item's style's sizes.
  const chosenStyle = items.data?.find((i) => i.id === itemId)?.catalog?.style_id;
  const sizes = sizesOf(prices.data?.styles.find((s) => s.id === chosenStyle)?.sizes);
  // A custom name only for styles that print names.
  const named = takesNames(prices.data?.addons, chosenStyle);
  // Bumped after each line is added, to start the item picker afresh.
  const [round, setRound] = useState(0);

  // existing: the order's line for the same item and size, as it was when the form was sent.
  type NewLine = { item_id: string; name: string; size: string; custom_name: string | null; quantity: number; existing?: { id: string; quantity: number } };
  const add = useDbAction({
    tables: ["order_items"],
    run: ({ item_id, size, custom_name, quantity, existing }: NewLine) =>
      saveLine(async () =>
        unwrap(
          existing
            ? await supabase.from("order_items").update({ quantity: existing.quantity + quantity }).eq("id", existing.id)
            : await supabase.from("order_items").insert({ order_id: order.id, item_id, size, custom_name, quantity }),
        ),
      ),
    success: ({ name, size, custom_name, quantity, existing }) =>
      existing
        ? `Added ${quantity} more ${name}, size ${size}${withName(custom_name)} (now ${existing.quantity + quantity}).`
        : `Added ${quantity} × ${name}, size ${size}${withName(custom_name)}.`,
    failure: ({ name }) => `Couldn't add ${name}`,
  });

  if (!items.data?.length) {
    return (
      <p className="muted small">
        {items.isPending ? (
          "Loading…"
        ) : (
          <>
            No items yet. <Link to="/items/new">Add an item</Link> first.
          </>
        )}
      </p>
    );
  }

  return (
    <form
      ref={form}
      className="line-form stepped"
      aria-label="Add an item"
      onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        const quantity = parseQuantity(String(values.get("quantity")));
        if (quantity === null) return notify("error", QUANTITY_RULE);
        const item_id = String(values.get("item_id"));
        const size = String(values.get("size"));
        const custom_name = cleanCustomName(String(values.get("custom_name") ?? ""));
        const name = items.data?.find((i) => i.id === item_id)?.name ?? "the item";
        const existing = orderLines.data?.find((l) => l.item_id === item_id && l.size === size && l.custom_name === custom_name);
        add.mutate(
          { item_id, name, size, custom_name, quantity, existing },
          {
            // Ready for the next line.
            onSuccess: () => {
              form.current?.reset();
              setItemId("");
              setSize("");
              setRound((r) => r + 1);
              onStyle("");
              setTimeout(() => firstSelect.current?.focus());
            },
          },
        );
      }}
    >
      <ItemGenderSelect
        key={round}
        items={items.data.map((i) => ({ id: i.id, gender: i.gender, catalogId: i.catalog_item_id, itemName: i.catalog?.name ?? i.name,
          ...styleOf(i.catalog?.style_id),
        }))}
        value={itemId}
        // A new item starts with no size (a One Size item fills its own in).
        onChange={(id) => {
          setItemId(id);
          setSize("");
        }}
        name="item_id"
        required
        selectRef={firstSelect}
        stepped
        onStyle={(name) => onStyle(prices.data?.styles.find((s) => s.name === name)?.id ?? "")}
      />
      {itemId && (
        <>
          <label className="narrow">
            Size
            <SizeSelect sizes={sizes} value={size} onChange={setSize} required />
          </label>
          <label className="narrow">
            Quantity
            <input type="number" name="quantity" min={1} step={1} required className="qty" />
          </label>
          {named && (
            <label>
              <Optional>Custom name</Optional>
              <input name="custom_name" maxLength={CUSTOM_NAME_MAX} className="custom-name" autoComplete="off" />
            </label>
          )}
          <button type="submit" className="primary" disabled={add.isPending}>
            Add item
          </button>
        </>
      )}
    </form>
  );
}

// The add-ons of the styles on the order, ticked for the whole order, as on the order form. Each tick is saved at once.
// The tick shows straight away (not after the order reloads), and the boxes stay usable while it saves, so nothing
// flickers. If a save fails, the ticks go back to what's saved. Nothing shows until there's a style with add-ons; one
// already ticked shows even when no item of its style is left, so that it can be unticked.
function OrderAddons({ order, styleIds }: { order: Order; styleIds: string[] }) {
  const addons = useAddonNames();
  const saved = order.addon_ids ?? [];
  const [ticked, setTicked] = useState<string[] | null>(null);
  const save = useDbAction({
    tables: ["orders"],
    run: async (ids: string[]) =>
      expectRows(
        unwrap(await supabase.from("orders").update({ addon_ids: ids }).eq("id", order.id).select("id")),
        "The add-ons weren't changed. You may not have permission.",
      ),
    success: () => "Saved the add-ons.",
    onError: () => setTicked(null),
    failure: () => "Couldn't change the add-ons",
  });
  const shown = (addons.data ?? []).filter((a) => styleIds.includes(a.style_id) || saved.includes(a.id)).map((a) => a.style_id);
  if (!shown.length) return null;
  return (
    <fieldset className="addon-fieldset order-addons">
      <legend>Add-ons for the whole order</legend>
      <AddonPicker
        addons={addons.data ?? []}
        styleIds={shown}
        chosen={ticked ?? saved}
        onChange={(ids) => {
          setTicked(ids);
          save.mutate(ids);
        }}
      />
    </fieldset>
  );
}
