import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Count, Dash, FormButtons, Missing, QueryGate, loadingState, Needed } from "../../components/ui";
import { useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { useItemLines, useItems, usePrices, type Item, type ItemLine } from "../../data/queries";
import { formatDate, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues } from "../../lib/forms";
import { sortBySize } from "../orders/lines";
import { useConfirm } from "../../components/Confirm";
import { ItemImageSection, ItemThumb } from "./ItemImage";

function ItemForm({ item }: { item?: Item }) {
  const save = useSaveRecord("items");
  const prices = usePrices();
  const { notify } = useNotice();
  const back = item ? `/items/${item.id}` : "/items";
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = { item_code: v.item_code, name: v.name, price_group_id: v.price_group_id || null };
          if (!row.item_code || !row.name) return notify("error", "The item needs an ID and a name.");
          save.mutate({ row, id: item?.id, label: row.name });
        }}
      >
        <label>
          <Needed>Item ID</Needed>
          <input name="item_code" required autoFocus autoComplete="off" className="mono" defaultValue={item?.item_code} placeholder="e.g. WMN-RACERBACK" />
        </label>
        <label>
          <Needed>Name</Needed>
          <input name="name" required autoComplete="off" defaultValue={item?.name} placeholder="e.g. Women's Racerback" />
        </label>
        <label>
          Style
          {/* Remounts once the styles have loaded, so the saved one is chosen. */}
          <select key={prices.data ? "loaded" : "loading"} name="price_group_id" defaultValue={item?.price_group_id ?? ""}>
            <option value="">None: not priced</option>
            {prices.data?.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <FormButtons label={item ? "Save changes" : "Add item"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding an item happens in a window over the list (#/items/new); it opens the new one's page.
function AddItem() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add item" onClose={() => navigate("/items")}>
      <ItemForm />
    </Dialog>
  );
}

// Why an item can't be deleted, or null when it can: the database refuses to delete an item that orders use.
const deleteBlocker = (i: Item) =>
  i.order_count ? `${i.name} is on ${plural(i.order_count, "order")}, so it can't be deleted. Remove it from those orders first.` : null;

export function ItemsPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  const items = useItems();
  const removeMany = useDeleteRecords("items", "items");

  if (id && id !== "new") {
    return (
      <QueryGate queries={[items]}>
        {() => {
          const item = items.data!.find((i) => i.id === id);
          return item ? <ItemPage item={item} editing={editing} /> : <Missing back="/items" backLabel="Items" what="item" />;
        }}
      </QueryGate>
    );
  }

  const all = items.data ?? [];
  return (
    <>
      {id === "new" && <AddItem />}
      <ListPage
        title="Items"
        count={all.length}
        newTo="/items/new"
        newLabel="Add"
        placeholder="Search items"
        loading={loadingState([items])}
        deletion={{
          nouns: "items",
          busy: removeMany.isPending,
          onDelete: async (ids, done) => {
            const picked = all.filter((i) => ids.includes(i.id));
            if (await ask(deleteManyMessage(picked.map((i) => i.name), "items")))
              removeMany.mutate(picked.map((i) => ({ id: i.id, label: i.name })), { onSettled: done });
          },
        }}
        head={
          <>
            <th className="thumb-col">
              <span className="sr-only">Image</span>
            </th>
            <SortHeader column="code">Item ID</SortHeader>
            <SortHeader column="name">Name</SortHeader>
            <SortHeader column="style" className="hide-sm">
              Style
            </SortHeader>
            <SortHeader column="orders" className="num hide-sm" firstDescending>
              Orders
            </SortHeader>
            <SortHeader column="pieces" className="num" firstDescending>
              Pieces ordered
            </SortHeader>
          </>
        }
        rows={all.map((i) => ({
          key: i.id,
          to: `/items/${i.id}`,
          label: i.name,
          sort: { code: i.item_code, name: i.name, style: i.price_group?.name ?? null, orders: i.order_count, pieces: i.pieces },
          blocker: deleteBlocker(i),
          search: `${i.item_code} ${i.name}`.toLowerCase(),
          cells: (
            <>
              <td className="thumb-col">
                <ItemThumb imageId={i.image_id} name={i.name} />
              </td>
              <td>
                <Link to={`/items/${i.id}`} className="strong mono">
                  {i.item_code}
                </Link>
              </td>
              <td>{i.name}</td>
              <td className="hide-sm">{i.price_group?.name ?? <Dash />}</td>
              <td className="num hide-sm">{i.order_count || <Dash />}</td>
              <td className="num">{i.pieces || <Dash />}</td>
            </>
          ),
        }))}
      />
    </>
  );
}

function ItemPage({ item, editing }: { item: Item; editing: boolean }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const remove = useDeleteRecord("items");
  // Delete is greyed out, saying why.
  const blocker = deleteBlocker(item);

  const confirmDelete = async () => {
    if (await ask(deleteMessage(item.name))) remove.mutate({ id: item.id, label: item.name });
  };

  return (
    <>
      <BackLink to="/items">Items</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{item.name}</h1>
          <p className="muted mono">{item.item_code}</p>
        </div>
        <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending || Boolean(blocker)} title={blocker ?? undefined}>
          Delete
        </button>
      </div>
      {/* Full-width blocks, one under the other, like every record page. */}
      <div className="detail-grid stacked titles-outside">
        <section className="card section">
          {/* Edit sits on the section it changes and opens a window over the page. */}
          <div className="section-head">
            <h2>Item details</h2>
            <Link to={`/items/${item.id}/edit`} className="button small">
              Edit
            </Link>
          </div>
          <dl className="details across">
            <div>
              <dt>Item ID</dt>
              <dd className="mono">{item.item_code}</dd>
            </div>
            <div>
              <dt>Name</dt>
              <dd>{item.name}</dd>
            </div>
            <div>
              <dt>Style</dt>
              <dd>{item.price_group ? <Link to="/prices">{item.price_group.name}</Link> : "None: not priced"}</dd>
            </div>
            <div>
              <dt>Added</dt>
              <dd>{formatDate(item.created_at)}</dd>
            </div>
          </dl>
        </section>
        <ItemImageSection item={item} />
        <section className="card section">
          <ItemOrders item={item} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit item" onClose={() => navigate(`/items/${item.id}`)}>
          <ItemForm item={item} />
        </Dialog>
      )}
    </>
  );
}

// The orders this item is on, with how many of each size.
function ItemOrders({ item }: { item: Item }) {
  const itemLines = useItemLines(item.id);
  const waiting = loadingState([itemLines]);
  // One row per order, newest first, with its lines of this item by size.
  const byOrder = new Map<string, { order: ItemLine["order"]; lines: ItemLine[] }>();
  for (const line of itemLines.data ?? []) {
    let row = byOrder.get(line.order_id);
    if (!row) byOrder.set(line.order_id, (row = { order: line.order, lines: [] }));
    row.lines.push(line);
  }
  const rows = [...byOrder.values()].map((row) => ({ ...row, lines: sortBySize(row.lines) }));

  return (
    <>
      <h2>
        Orders <Count n={rows.length} />
      </h2>
      {waiting ??
        (rows.length ? (
          <div className="table-wrap">
            <table className="static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Sizes</th>
                  <th className="num">Pieces</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ order, lines }) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/customs/${order.id}`} className="strong mono">
                        {order.margen_order_id}
                      </Link>
                    </td>
                    <td>
                      {lines.map((l, i) => (
                        <span key={l.id}>
                          {i > 0 && " · "}
                          {l.size}&nbsp;<span className="muted">×</span>&nbsp;{l.quantity}
                        </span>
                      ))}
                    </td>
                    <td className="num">{lines.reduce((sum, l) => sum + l.quantity, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">Not on any order yet.</p>
        ))}
    </>
  );
}
