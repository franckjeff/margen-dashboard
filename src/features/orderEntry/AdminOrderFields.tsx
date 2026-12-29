import { SearchSelect, organizationOptions } from "../../components/SearchSelect";
import { Needed, Optional } from "../../components/ui";
import { useOrganizations } from "../../data/queries";

// The order's own details, which only an admin gives: its Margen order ID and organization.
export function AdminOrderFields({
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
