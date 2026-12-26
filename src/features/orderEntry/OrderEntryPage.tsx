import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { SearchSelect, organizationOptions } from "../../components/SearchSelect";
import { NewOrganizationForm } from "../organizations/OrganizationsPage";
import { useMyOrganizations } from "../organizations/ShipsTo";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useSignedIn } from "../../auth/AuthProvider";
import { EmailInput, Optional, SizeSelect, Needed } from "../../components/ui";
import { keys, useOrganizations, usePrices } from "../../data/queries";
import { SIZES, sizesOf } from "../../lib/constants";
import { formValues } from "../../lib/forms";
import { downloadSheets, readSheets } from "../../lib/spreadsheet";
import { DbError, messageOf, supabase } from "../../lib/supabase";
import { byCustomName, CUSTOM_NAME_MAX, cleanCustomName } from "../orders/lines";
import { QuoteSummary } from "../prices/QuoteSummary";
import { AddonPicker } from "../prices/AddonPicker";
import { asCurrency, takesNames } from "../prices/pricing";
import { ItemThumb } from "../items/ItemImage";
import { ItemGenderSelect } from "../items/ItemGenderSelect";
import { EventPicker } from "../events/EventPicker";
import { linesFromWorkbook, mergeLines, MAX_QUANTITY, templateSheets, type EntryItem, type EntryLine } from "./orderTemplate";

// The order form (#/order), the one place orders start. Clubs send an order request with items, sizes and quantities
// ("Submit an order"), which admins turn into an order on the Order requests page. Admins create the order itself
// ("New order"): with its Margen order ID and organization, and its items now or later, in one step. From an
// organization's page (#/order?organization=<id>) that organization is already chosen. People without an account ask
// for a quote instead (#/quote), which becomes a lead.
export function OrderEntryPage() {
  const items = useQuery({
    queryKey: keys.orderEntryItems,
    queryFn: async (): Promise<EntryItem[]> => {
      const { data, error } = await supabase.rpc("order_entry_items");
      if (error) throw new DbError(error);
      return data;
    },
  });
  const [sentTo, setSentTo] = useState<{ organization: string; email: string } | null>(null);

  return (
    <div className="order-entry">
      <div>
        {sentTo ? (
          <section className="card section public-done">
            <h1>Thank you</h1>
            <p>
              We've received the order request from <strong>{sentTo.organization}</strong>. We'll be in touch at{" "}
              <strong>{sentTo.email}</strong> to confirm it.
            </p>
            <button type="button" className="primary" onClick={() => setSentTo(null)}>
              Send another order
            </button>
          </section>
        ) : items.isPending ? (
          <p className="empty">Loading…</p>
        ) : items.isError ? (
          <p className="notice error">The order form couldn't load: {messageOf(items.error)}. Please refresh the page.</p>
        ) : (
          <OrderEntryForm items={items.data} onSent={setSentTo} />
        )}
      </div>
    </div>
  );
}

function OrderEntryForm({ items, onSent }: { items: EntryItem[]; onSent: (sent: { organization: string; email: string }) => void }) {
  const { role, email, firstName } = useSignedIn();
  // Admins create the order itself; clubs send a request.
  const isAdmin = role === "admin";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [params] = useSearchParams();
  // The admin's chosen organization: from an organization's page, it starts chosen.
  const [chosenOrganization, setChosenOrganization] = useState(isAdmin ? (params.get("organization") ?? "") : "");
  const [addingOrganization, setAddingOrganization] = useState(false);
  // Bumped when one is added here, so the box starts again showing it.
  const [organizationsAdded, setOrganizationsAdded] = useState(0);
  // A club sees only their own organizations: with one, its name fills in the form; with several, they choose. An
  // admin types the name (their list is every organization, to find its currency).
  const organizations = useMyOrganizations(role === "club" || role === "admin");
  const own = role === "club" ? (organizations.data ?? []).map((o) => o.name) : [];
  const ownOrganization = own.length === 1 ? own[0] : "";
  // The order is priced in the chosen organization's currency, as the database will price it.
  const [typedOrganization, setTypedOrganization] = useState<string | null>(null);
  const chosenName = (typedOrganization ?? ownOrganization).trim().toLowerCase();
  const currency = asCurrency(
    organizations.data?.find((o) => (isAdmin ? o.id === chosenOrganization : o.name.trim().toLowerCase() === chosenName))?.currency,
  );
  const [lines, setLines] = useState<EntryLine[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileProblems, setFileProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The line being added.
  const [itemId, setItemId] = useState("");
  const [size, setSize] = useState("");
  const [quantity, setQuantity] = useState("");
  const [customName, setCustomName] = useState("");
  // The add-ons ticked for the order; each is charged on the pieces of its own style.
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const prices = usePrices();
  const groupOf = (id: string) => items.find((i) => i.id === id)?.price_group_id ?? null;
  // The styles in the order so far, whose add-ons can be ticked.
  const orderStyles = [...new Set(lines.map((l) => prices.data?.groups.find((g) => g.id === groupOf(l.item_id))?.style_id).filter((s): s is string => !!s))];
  const addons = (prices.data?.addons ?? []).map((a) => ({ ...a, style: prices.data?.styles.find((s) => s.id === a.style_id)?.name ?? "" }));
  // Only add-ons of styles still in the order are sent.
  const ticked = addonIds.filter((id) => orderStyles.includes(addons.find((a) => a.id === id)?.style_id ?? ""));

  // The style chosen for the next item: its add-ons show straight away, with those of the styles in the order.
  const [nextStyle, setNextStyle] = useState("");
  const shownStyles = [...orderStyles, prices.data?.styles.find((s) => s.name === nextStyle)?.id ?? ""];
  const shownAddons = addons.filter((a) => shownStyles.includes(a.style_id));

  // Whether an item's style prints names (a name print add-on): only then can its lines have a custom name.
  const styleIdOf = (item?: EntryItem) => prices.data?.styles.find((s) => s.name === item?.style_name)?.id;
  const namedItem = (item?: EntryItem) => takesNames(prices.data?.addons, styleIdOf(item));
  const chosenImage = items.find((i) => i.id === itemId)?.image_id;
  const chosenTakesNames = namedItem(items.find((i) => i.id === itemId));
  // The items as the order template reads them: with their style's sizes, and whether they take names.
  const fileItems = items.map((i) => ({ ...i, takes_names: namedItem(i) }));
  const nameOf = (id: string) => items.find((i) => i.id === id)?.name ?? "Unknown item";
  const sorted = [...lines].sort(
    (a, b) => nameOf(a.item_id).localeCompare(nameOf(b.item_id)) || SIZES.indexOf(a.size) - SIZES.indexOf(b.size) || byCustomName(a, b),
  );
  const pieces = lines.reduce((sum, l) => sum + l.quantity, 0);

  function addLine() {
    const n = Number(quantity);
    if (!itemId || !size) return setError("Choose an item, its gender and a size.");
    if (!Number.isInteger(n) || n < 1 || n > MAX_QUANTITY) return setError(`Enter a quantity from 1 to ${MAX_QUANTITY}.`);
    setLines((current) => mergeLines(current, [{ item_id: itemId, size, custom_name: chosenTakesNames ? cleanCustomName(customName) : null, quantity: n }]));
    setError(null);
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

  async function downloadTemplate() {
    try {
      // A sheet per style, with its add-ons.
      const styleOf = (i: EntryItem) => prices.data?.groups.find((g) => g.id === i.price_group_id)?.style_id ?? null;
      await downloadSheets("margen-order-template.xlsx", templateSheets(items, styleOf, prices.data?.styles ?? [], prices.data?.addons ?? []));
    } catch (problem) {
      setError(`Couldn't create the template: ${messageOf(problem)}`);
    }
  }

  async function readTemplate(file: File) {
    try {
      const read = linesFromWorkbook(await readSheets(file), fileItems, prices.data?.styles ?? [], prices.data?.addons ?? []);
      setFileProblems(read.errors);
      // The add-ons marked yes are ticked, with any already ticked.
      if (read.addon_ids?.length) setAddonIds((current) => [...new Set([...current, ...(read.addon_ids ?? [])])]);
      if (read.lines.length) {
        setLines((current) => mergeLines(current, read.lines));
        setFileName(file.name);
      }
      setError(null);
    } catch (problem) {
      setFileProblems([]);
      setError(problem instanceof Error && problem.message.startsWith("This file") ? problem.message : `Couldn't read ${file.name}: ${messageOf(problem)}`);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    const v = formValues(event);
    if (isAdmin) return create(v);
    if (!lines.length) return setError("Add at least one item, or upload the order template.");
    setBusy(true);
    // Blank optional fields are sent as "": the database stores them as empty.
    const { error: failed } = await supabase.rpc("submit_order_request", {
      organization_name: v.organization_name,
      contact_name: v.contact_name,
      email: v.email,
      phone: v.phone ?? "",
      notes: v.notes ?? "",
      file_name: fileName ?? "",
      lines,
      website: v.website ?? "",
      addon_ids: ticked,
      needed_by: v.needed_by,
      event_id: v.event_id || undefined,
    });
    setBusy(false);
    if (failed) return setError(`Your order wasn't sent: ${failed.message}`);
    onSent({ organization: v.organization_name.trim(), email: v.email.trim() });
  }

  // An admin's order is made at once, with its items (if any), add-ons and note, all or nothing; its page then opens.
  async function create(v: Record<string, string>) {
    setBusy(true);
    const { data: id, error: failed } = await supabase.rpc("create_order", {
      margen_order_id: v.margen_order_id,
      organization_id: chosenOrganization || undefined,
      addon_ids: ticked,
      needed_by: v.needed_by || undefined,
      event_id: v.event_id || undefined,
      lines,
      note: v.notes ?? "",
    });
    setBusy(false);
    if (failed) return setError(`The order wasn't created: ${failed.message}`);
    await queryClient.invalidateQueries();
    notify("success", `Order ${v.margen_order_id.trim()} created.`);
    navigate(`/customs/${id}`);
  }

  return (
    <>
    <form className="stack titles-outside" onSubmit={send}>
      <div>
        <h1>{isAdmin ? "New order" : "Submit an order"}</h1>
        <p className="muted">
          {isAdmin
            ? "Create an order with its items. Add them now, or later on the order's page."
            : "Tell us what you need. We'll confirm your order by email."}
        </p>
      </div>

      {isAdmin && (
        <AdminOrderFields
          chosen={chosenOrganization}
          onChoose={setChosenOrganization}
          added={organizationsAdded}
          onAddOrganization={() => setAddingOrganization(true)}
        />
      )}

      {!isAdmin && (
      <section className="card section stack">
        <h2>Your details</h2>
        <label>
          <Needed>Organization or club</Needed>
          {own.length > 1 ? (
            <select name="organization_name" required defaultValue="" onChange={(e) => setTypedOrganization(e.target.value)}>
              <option value="" disabled>
                Choose which organization the order is for
              </option>
              {own.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <input
              name="organization_name"
              key={ownOrganization}
              defaultValue={ownOrganization}
              required
              maxLength={200}
              autoComplete="organization"
              onChange={(e) => setTypedOrganization(e.target.value)}
            />
          )}
        </label>
        <div className="field-row">
          <label>
            <Needed>Your name</Needed>
            <input name="contact_name" defaultValue={role === "club" ? (firstName ?? "") : ""} required maxLength={200} autoComplete="name" />
          </label>
          <label>
            <Needed>Email</Needed>
            <EmailInput name="email" defaultValue={role === "club" ? email : ""} required autoComplete="email" />
          </label>
        </div>
        <label>
          <Optional>Phone</Optional>
          <input name="phone" type="tel" maxLength={50} autoComplete="tel" />
        </label>
        {/* A trap for bots: hidden from people and screen readers, so only a bot fills it in. */}
        <label className="trap" aria-hidden="true">
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </section>
      )}

      <section className="card section stack">
        <h2>When you need it</h2>
        <label>
          {isAdmin ? <Optional>Needed by</Optional> : <Needed>Needed by</Needed>}
          <input type="date" name="needed_by" required={!isAdmin} min={new Date().toLocaleDateString("en-CA")} />
        </label>
        <p className="muted small">The day you need the order in hand. If it's for a race, find it in the list, or add it if it's missing.</p>
        <EventPicker label={<Optional>Race</Optional>} />
      </section>

      <section className="card section stack">
        <h2>Items</h2>
        {!lines.length && <p className="muted">Choose a style to add {isAdmin ? "the" : "your"} first item.</p>}
        {/* One box at a time: the style, then the item, then the rest. */}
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
            onStyle={setNextStyle}
          />
          {/* The chosen item's front image, if it has one, so clubs see what they're ordering. */}
          {chosenImage && <ItemThumb imageId={chosenImage} name="the chosen item" />}
          {itemId && (
            <>
              <label className="narrow">
                Size
                <SizeSelect sizes={sizesOf(items.find((i) => i.id === itemId)?.style_sizes)} value={size} onChange={setSize} />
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

        {lines.length ? (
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
                        onClick={() => setLines((current) => current.filter((c) => c !== l))}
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
        ) : null}
        {shownAddons.length > 0 && (
          <fieldset className="addon-fieldset order-addons">
            <legend>Add-ons for the whole order</legend>
            <AddonPicker
              addons={addons}
              styleIds={shownStyles}
              chosen={addonIds.filter((id) => shownAddons.some((a) => a.id === id))}
              onChange={setAddonIds}
              currency={currency}
            />
          </fieldset>
        )}
        <div className="public-upload">
          <p className="muted small">
            Ordering a lot? <button type="button" className="link-button" onClick={downloadTemplate} disabled={prices.isPending}>Download the order template</button>:
            it has a sheet per style. Fill in a quantity for each item and size, type yes beside the style&apos;s add-ons you want, and on
            its Names sheet one row for each name to print, with its quantity, then upload it here.
          </p>
          <label>
            <Optional>Upload the filled-in template</Optional>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) readTemplate(file);
                event.target.value = "";
              }}
            />
          </label>
          {fileProblems.length > 0 && (
            <div className="notice error">
              <p>Some rows of the file couldn't be used{lines.length ? "; the others were added" : ""}:</p>
              <ul>
                {fileProblems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="card section stack">
        <h2>Price</h2>
        {prices.isPending ? (
          <p className="empty">Loading prices…</p>
        ) : prices.isError ? (
          <p className="muted">The prices couldn't load. We'll confirm the price with your order.</p>
        ) : (
          <QuoteSummary
            lines={lines}
            styleOf={groupOf}
            prices={prices.data}
            options={{ addon_ids: ticked }}
            nameOf={nameOf}
            currency={currency}
          />
        )}
      </section>

      <section className="card section stack">
        <h2>Anything else?</h2>
        <label>
          <Optional>Notes</Optional>
          <textarea name="notes" rows={4} maxLength={5000} placeholder="Deadlines, colors, numbers to print…" />
        </label>
      </section>

      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary public-send" disabled={busy}>
        {isAdmin ? (busy ? "Creating…" : lines.length ? "Create order" : "Create order without items") : busy ? "Sending…" : "Send order"}
      </button>
    </form>
    {addingOrganization && (
      <Dialog title="Add organization" onClose={() => setAddingOrganization(false)}>
        <NewOrganizationForm
          submitLabel="Add organization"
          intro={<p className="muted small">It&apos;s chosen for this order once it&apos;s added. The rest of the order stays as you filled it in.</p>}
          onCancel={() => setAddingOrganization(false)}
          onAdded={async (organizationId) => {
            // Wait for the lists to have it, so the Organization box can show it and its currency.
            await queryClient.refetchQueries({ queryKey: keys.organizations });
            setChosenOrganization(organizationId);
            setOrganizationsAdded((n) => n + 1);
            setAddingOrganization(false);
          }}
        />
      </Dialog>
    )}
    </>
  );
}

// The order's own details, which only an admin gives: its Margen order ID and organization.
function AdminOrderFields({
  chosen,
  onChoose,
  added,
  onAddOrganization,
}: {
  chosen: string;
  onChoose: (id: string) => void;
  added: number;
  onAddOrganization: () => void;
}) {
  const organizations = useOrganizations();
  return (
    <section className="card section stack">
      <h2>Order</h2>
      <label>
        <Needed>Margen order ID</Needed>
        <input name="margen_order_id" required autoFocus autoComplete="off" maxLength={100} placeholder="e.g. 2026_1_OUTRIGGER" />
      </label>
      {/* Optional: an order can be added before its club is known, but it can't be sent to a factory without one. */}
      <SearchSelect
        name="organization_id"
        label={<Optional>Organization</Optional>}
        options={organizationOptions(organizations.data)}
        defaultValue={chosen}
        emptyLabel="No organization"
        disabled={organizations.isPending}
        onChange={onChoose}
        key={`${organizations.data ? "ready" : "loading"}-${added}`}
      />
      <p className="small muted">
        Not in the list?{" "}
        <button type="button" className="link-button" onClick={onAddOrganization}>
          Add a new organization
        </button>
      </p>
      <p className="muted small">
        The order starts as New. Once it&apos;s complete, send it to a factory.
      </p>
    </section>
  );
}
