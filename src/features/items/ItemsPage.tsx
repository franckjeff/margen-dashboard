import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { FormButtons, loadingState, Needed } from "../../components/ui";
import { useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { useCatalog, usePrices, type CatalogItem } from "../../data/queries";
import { plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { ITEM_IMAGE_TYPES, uploadItemImage } from "../../lib/pictures";
import { useConfirm } from "../../components/Confirm";
import { GENDERS, genderLabel, genderOrder, type PriceList } from "../prices/pricing";
import { ItemImageSection, ItemThumb } from "./ItemImage";
import { StylesTable } from "./StylesTable";

// Items (see the styles_items_genders migration): each belongs to a style and one of its price groups, and comes in
// one or more genders, each with its own item ID (the code on order lines, spreadsheets and job sheets). The styles,
// with their minimums and price groups, are kept under the list; the groups' prices are on the Prices page.

// image: a front image chosen for a gender not saved yet, added once it is.
type GenderCode = { gender: string; item_code: string; image?: File };

// Saves an item and its genders: removed genders first (refused by the database when orders use them), then changed
// codes, then new genders, so a code can move from one gender to another; then the images chosen for new genders.
// Returns the item's id, and the genders whose image couldn't be added (the item itself is saved).
async function saveItem(row: { name: string; style_id: string; price_group_id: string | null }, id: string | undefined, wanted: GenderCode[], had: CatalogItem["genders"]) {
  const saved = (
    id
      ? unwrap(await supabase.from("catalog_items").update(row).eq("id", id).select("id").single())
      : unwrap(await supabase.from("catalog_items").insert(row).select("id").single())
  ) as { id: string };
  const removed = had.filter((h) => !wanted.some((w) => w.gender === h.gender));
  for (const r of removed) {
    const { error } = await supabase.from("items").delete().eq("id", r.id);
    if (error) throw new Error(`${row.name} · ${genderLabel(r.gender)} is on orders, so it can't be removed (${messageOf(error)}).`);
  }
  for (const w of wanted) {
    const old = had.find((h) => h.gender === w.gender);
    if (old && old.item_code !== w.item_code) unwrap(await supabase.from("items").update({ item_code: w.item_code }).eq("id", old.id).select("id"));
  }
  const added = wanted.filter((w) => !had.some((h) => h.gender === w.gender));
  // The name is set by the database from the item and gender.
  const made = added.length
    ? (unwrap(
        await supabase
          .from("items")
          .insert(added.map((w) => ({ catalog_item_id: saved.id, gender: w.gender, item_code: w.item_code, name: row.name })))
          .select("id, gender"),
      ) as { id: string; gender: string }[])
    : [];
  const failed: string[] = [];
  for (const w of added) {
    const gender = made.find((m) => m.gender === w.gender);
    if (!w.image || !gender) continue;
    await uploadItemImage(w.image, gender.id).catch((error: unknown) => failed.push(`${genderLabel(w.gender)} (${messageOf(error)})`));
  }
  return { id: saved.id, failed };
}

const groupName = (prices: PriceList | undefined, groupId: string | null) => {
  const g = prices?.groups.find((x) => x.id === groupId);
  return g ? `Group ${g.number}` : null;
};
const styleName = (prices: PriceList | undefined, styleId: string) => prices?.styles.find((s) => s.id === styleId)?.name ?? "";

// A front image chosen for a gender before it's saved: a small preview, or a button to choose one.
function NewImage({ label, disabled, file, onChange }: { label: string; disabled: boolean; file?: File; onChange: (file?: File) => void }) {
  const shown = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  // Let the preview go once it's no longer shown.
  useEffect(() => () => void (shown && URL.revokeObjectURL(shown)), [shown]);
  return (
    <span className="new-image">
      {shown ? (
        <>
          <img className="item-thumb" src={shown} alt={`Front image for ${label}`} />
          <button type="button" className="small" onClick={() => onChange(undefined)} aria-label={`Remove the image for ${label}`}>
            Remove
          </button>
        </>
      ) : (
        <label className={`button small${disabled ? " disabled" : ""}`}>
          Add image
          <input
            type="file"
            className="sr-only"
            accept={ITEM_IMAGE_TYPES.join(",")}
            disabled={disabled}
            aria-label={`Front image for ${label}`}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = "";
              if (picked && ITEM_IMAGE_TYPES.includes(picked.type)) onChange(picked);
            }}
          />
        </label>
      )}
    </span>
  );
}

// images: shown under the name, style and price group (the Edit window's front images).
function ItemForm({ item, images }: { item?: CatalogItem; images?: ReactNode }) {
  const prices = usePrices();
  const { notify } = useNotice();
  const had = item?.genders ?? [];
  // Genders whose chosen image couldn't be added: the item's window opens again, to add them there.
  const failedImages = useRef<string[]>([]);
  const save = useSaveRecord(
    "catalog_items",
    async (row, id) => {
      const { wanted, ...rest } = row as { name: string; style_id: string; price_group_id: string | null; wanted: GenderCode[] };
      const result = await saveItem(rest, id, wanted, had);
      failedImages.current = result.failed;
      if (result.failed.length)
        setTimeout(() => notify("error", `Saved ${rest.name}, but these images weren't added: ${result.failed.join(", ")}. Add them here.`, { keep: true }));
      return result.id;
    },
    // Back to the list, where the item is; or to its window when an image is still to add.
    (savedId) => (failedImages.current.length ? `/items/${savedId}` : "/items"),
  );
  const [chosen, setChosen] = useState<Record<string, File | undefined>>({});
  const [styleId, setStyleId] = useState(item?.style_id ?? "");
  const [codes, setCodes] = useState<Record<string, string>>(Object.fromEntries(had.map((h) => [h.gender, h.item_code])));
  const [ticked, setTicked] = useState<Record<string, boolean>>(Object.fromEntries(had.map((h) => [h.gender, true])));
  const back = "/items";
  const styles = prices.data?.styles ?? [];
  const groups = (prices.data?.groups ?? []).filter((g) => g.style_id === styleId);

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        const v = formValues(event);
        const wanted = GENDERS.filter((g) => ticked[g.value]).map((g) => ({ gender: g.value, item_code: (codes[g.value] ?? "").trim(), image: chosen[g.value] }));
        if (!v.name || !styleId) return notify("error", "The item needs a name and a style.");
        if (!wanted.length) return notify("error", "Tick at least one gender, with its item ID.");
        const missing = wanted.find((w) => !w.item_code);
        if (missing) return notify("error", `Enter the item ID for ${genderLabel(missing.gender)}.`);
        if (new Set(wanted.map((w) => w.item_code.toLowerCase())).size < wanted.length) return notify("error", "Each gender needs its own item ID.");
        save.mutate({ row: { name: v.name, style_id: styleId, price_group_id: v.price_group_id || null, wanted }, id: item?.id, label: v.name });
      }}
    >
      <label>
        <Needed>Name</Needed>
        <input name="name" required autoFocus autoComplete="off" defaultValue={item?.name} placeholder="e.g. Short Sleeve" />
      </label>
      <div className="field-row">
        <label>
          <Needed>Style</Needed>
          <select key={prices.data ? "loaded" : "loading"} name="style_id" required value={styleId} onChange={(e) => setStyleId(e.target.value)}>
            <option value="" disabled>
              Choose a style
            </option>
            {styles.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Price group
          {/* Remounts with the style, so a group of another style is never kept. */}
          <select key={`${styleId}-${prices.data ? "loaded" : "loading"}`} name="price_group_id" defaultValue={item?.style_id === styleId ? (item?.price_group_id ?? "") : ""}>
            <option value="">None yet: not priced</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                Group {g.number}
                {g.label.includes(": ") ? ` (${g.label.split(": ")[1]})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      {images}
      <fieldset className="gender-codes">
        <legend>
          <Needed>Genders and item IDs</Needed>
        </legend>
        <p className="muted small">
          Tick each gender it comes in. Each has its own item ID, used on orders, spreadsheets and job sheets, and its own front image (JPEG, PNG or
          WebP, made at most 1600 pixels wide).
        </p>
        {GENDERS.map((g) => (
          <div key={g.value} className="gender-code">
            <label className="check">
              <input
                type="checkbox"
                checked={Boolean(ticked[g.value])}
                onChange={(e) => setTicked((t) => ({ ...t, [g.value]: e.target.checked }))}
              />{" "}
              {g.label}
            </label>
            <input
              className="mono"
              aria-label={`Item ID for ${g.label}`}
              autoComplete="off"
              placeholder={ticked[g.value] ? "e.g. WM-SS" : ""}
              disabled={!ticked[g.value]}
              value={codes[g.value] ?? ""}
              onChange={(e) => setCodes((c) => ({ ...c, [g.value]: e.target.value }))}
            />
            {/* A gender already saved has its image section above; a new one can be given its image here. */}
            {had.some((h) => h.gender === g.value) ? (
              <span />
            ) : (
              <NewImage
                label={g.label}
                disabled={!ticked[g.value]}
                file={ticked[g.value] ? chosen[g.value] : undefined}
                onChange={(file) => setChosen((i) => ({ ...i, [g.value]: file }))}
              />
            )}
          </div>
        ))}
      </fieldset>
      <FormButtons label={item ? "Save changes" : "Add item"} cancel={back} busy={save.isPending} />
    </form>
  );
}

// Adding an item happens in a window over the list (#/items/new); saving goes back to the list.
function AddItem() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add item" onClose={() => navigate("/items")}>
      <ItemForm />
    </Dialog>
  );
}

// Editing an item happens in a window over the list (#/items/<id>), with each gender's front image, and Delete.
function EditItem({ item }: { item: CatalogItem }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const remove = useDeleteRecord("catalog_items");
  // Delete is greyed out, saying why.
  const blocker = deleteBlocker(item);
  return (
    <Dialog title={`Edit ${item.name}`} onClose={() => navigate("/items")}>
      <div className="stack">
        <ItemForm
          item={item}
          // Each gender has its own front image, under the item's name, style and group.
          images={sortedGenders(item).map((g) => (
            <ItemImageSection
              key={g.id}
              item={{ id: g.id, name: `${item.name} · ${genderLabel(g.gender)}`, image_id: g.image_id }}
              title={`Front image · ${genderLabel(g.gender)}`}
            />
          ))}
        />
        <div className="dialog-danger">
          <button
            type="button"
            className="danger small"
            disabled={remove.isPending || Boolean(blocker)}
            title={blocker ?? undefined}
            onClick={async () => (await ask(deleteMessage(item.name))) && remove.mutate({ id: item.id, label: item.name })}
          >
            {remove.isPending ? "Deleting…" : "Delete item"}
          </button>
          {blocker && <p className="muted small">{blocker}</p>}
        </div>
      </div>
    </Dialog>
  );
}

// Why an item can't be deleted, or null when it can: the database refuses to delete an item that orders use.
const deleteBlocker = (i: CatalogItem) =>
  i.order_count ? `${i.name} is on ${plural(i.order_count, "order")}, so it can't be deleted. Remove it from those orders first.` : null;

const sortedGenders = (i: CatalogItem) => [...i.genders].sort((a, b) => genderOrder(a.gender) - genderOrder(b.gender));

// The items, one row per gender, with Add and Edit in windows over the list (#/items/new, #/items/<id>).
export function ItemsPage({ id }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  const items = useCatalog();
  const prices = usePrices();
  const removeMany = useDeleteRecords("catalog_items", "items");

  const editing = id && id !== "new" ? items.data?.find((i) => i.id === id) : undefined;

  // In the styles' order, then each style's.
  const stylePosition = (styleId: string) => prices.data?.styles.find((s) => s.id === styleId)?.position ?? 0;
  const all = [...(items.data ?? [])].sort((a, b) => stylePosition(a.style_id) - stylePosition(b.style_id) || a.position - b.position);
  return (
    <>
      {id === "new" && <AddItem />}
      {editing && <EditItem key={editing.id} item={editing} />}
      <ListPage
        title="Items"
        newTo="/items/new"
        newLabel="Add"
        placeholder="Search items or item IDs"
        loading={loadingState([items, prices])}
        // A table per style, its name above it, as on Prices.
        groups={(prices.data?.styles ?? []).map((st) => ({ key: st.id, label: st.name }))}
        separate
        deletion={{
          nouns: "items",
          busy: removeMany.isPending,
          onDelete: async (ids, done) => {
            // A row is one gender of an item; ticking any of its rows deletes the whole item.
            const picked = all.filter((i) => i.genders.some((g) => ids.includes(g.id)));
            if (await ask(deleteManyMessage(picked.map((i) => i.name), "items")))
              removeMany.mutate(picked.map((i) => ({ id: i.id, label: i.name })), { onSettled: done });
          },
        }}
        head={
          <>
            <th className="thumb-col">
              <span className="sr-only">Image</span>
            </th>
            <SortHeader column="name">Name</SortHeader>
            <SortHeader column="group" className="hide-sm">
              Price group
            </SortHeader>
            <SortHeader column="gender">Gender</SortHeader>
            <SortHeader column="code">Item ID</SortHeader>
          </>
        }
        // One row per gender, each with its item ID; the item's name, style and group repeat on each.
        rows={all.flatMap((i) =>
          sortedGenders(i).map((g) => ({
            key: g.id,
            to: `/items/${i.id}`,
            label: `${i.name} · ${genderLabel(g.gender)}`,
            group: i.style_id,
            sort: {
              name: `${i.name} ${genderOrder(g.gender)}`,
              style: `${String(stylePosition(i.style_id)).padStart(4, "0")}${String(i.position).padStart(4, "0")}${genderOrder(g.gender)}`,
              group: groupName(prices.data, i.price_group_id),
              gender: `${genderOrder(g.gender)} ${i.name}`,
              code: g.item_code,
            },
            blocker: deleteBlocker(i),
            search: `${i.name} ${styleName(prices.data, i.style_id)} ${genderLabel(g.gender)} ${g.item_code}`.toLowerCase(),
            cells: (
              <>
                <td className="thumb-col">
                  <ItemThumb imageId={g.image_id} name={`${i.name} · ${genderLabel(g.gender)}`} />
                </td>
                <td>
                  <Link to={`/items/${i.id}`} className="strong">
                    {i.name}
                  </Link>
                </td>
                <td className="hide-sm">{groupName(prices.data, i.price_group_id) ?? <span className="muted">Not priced</span>}</td>
                <td>{genderLabel(g.gender)}</td>
                <td className="mono">{g.item_code}</td>
              </>
            ),
          })),
        )}
      />
      {/* The styles beside the items in them: their minimums and price groups. */}
      {prices.data && (
        <div className="detail-grid stacked titles-outside items-styles">
          <section className="card section">
            <StylesTable prices={prices.data} />
          </section>
        </div>
      )}
    </>
  );
}
