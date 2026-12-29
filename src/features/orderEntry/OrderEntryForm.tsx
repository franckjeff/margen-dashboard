import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { Needed, Optional } from "../../components/ui";
import { keys, usePrices } from "../../data/queries";
import { formValues } from "../../lib/forms";
import { supabase } from "../../lib/supabase";
import { EventPicker } from "../events/EventPicker";
import { NewOrganizationForm } from "../organizations/OrganizationsPage";
import { useMyOrganizations } from "../organizations/ShipsTo";
import { AddonPicker } from "../prices/AddonPicker";
import { QuoteSummary } from "../prices/QuoteSummary";
import { asCurrency, takesNames } from "../prices/pricing";
import { AddLine } from "./AddLine";
import { ClubDetails } from "./ClubDetails";
import { LinesTable } from "./LinesTable";
import { TemplateUpload } from "./TemplateUpload";
import { AdminOrderFields } from "./AdminOrderFields";
import { type EntryItem, type EntryLine, mergeLines } from "./orderTemplate";

export function OrderEntryForm({ items, onSent }: { items: EntryItem[]; onSent: (sent: { organization: string; email: string }) => void }) {
  const { role } = useSignedIn();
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
  const nameOf = (id: string) => items.find((i) => i.id === id)?.name ?? "Unknown item";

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

      {!isAdmin && <ClubDetails own={own} onOrganization={setTypedOrganization} />}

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
        <AddLine
          items={items}
          takesNames={namedItem}
          onStyle={setNextStyle}
          onAdd={(line) => {
            setLines((current) => mergeLines(current, [line]));
            setError(null);
          }}
          onError={setError}
        />

        {lines.length > 0 && <LinesTable lines={lines} items={items} nameOf={nameOf} onRemove={(line) => setLines((current) => current.filter((c) => c !== line))} />}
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
        <TemplateUpload
          items={items}
          prices={prices}
          takesNames={namedItem}
          hasLines={lines.length > 0}
          onRead={(read, name) => {
            // The add-ons marked yes are ticked, with any already ticked.
            if (read.addon_ids?.length) setAddonIds((current) => [...new Set([...current, ...(read.addon_ids ?? [])])]);
            if (read.lines.length) {
              setLines((current) => mergeLines(current, read.lines));
              setFileName(name);
            }
            setError(null);
          }}
          onError={setError}
        />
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
