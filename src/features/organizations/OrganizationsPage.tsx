import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import {
  BackLink,
  Count,
  Dash,
  FormButtons,
  Missing,
  OrDash,
  OrderBadge,
  PanelHead,
  ProductionBadge,
  QueryGate,
  loadingState,
} from "../../components/ui";
import { deleteRow, useDbAction, useDeleteRecord, useSaveRecord } from "../../data/mutations";
import { countNotes, useNotesAbout, useOrdersOf, useOrganizations, type Organization } from "../../data/queries";
import { addressLines, formatDate, fullName, hasAddressPart, place, plural } from "../../lib/format";
import { AddressInputs } from "../contacts/ContactDetails";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { useUiState } from "../../lib/uiState";
import { NotesSection } from "../notes/NotesSection";
import { LinkedContacts } from "../contacts/LinkedContacts";
import { useConfirm } from "../../components/Confirm";
import { MissingInformation, WarningSign } from "../../components/Checks";
import { failing } from "../../lib/checks";
import { organizationChecks } from "./checks";
import { OrganizationNameField, duplicateOf } from "./duplicates";

function OrganizationForm({ org }: { org?: Organization }) {
  const save = useSaveRecord("organizations");
  const organizations = useOrganizations();
  const { notify } = useNotice();
  const back = org ? `/organizations/${org.id}` : "/organizations";
  return (
    <>
      {org && <PanelHead title="Edit organization" close={back} />}
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = {
            name: v.name,
            recipient_name: orNull(v.recipient_name),
            recipient_phone: orNull(v.recipient_phone),
            address_line1: orNull(v.address_line1),
            address_line2: orNull(v.address_line2),
            city: orNull(v.city),
            postal_code: orNull(v.postal_code),
            state: orNull(v.state),
            country: orNull(v.country),
          };
          if (!row.name) return notify("error", "The organization needs a name.");
          if (hasAddressPart(v) && (!row.recipient_name || !row.recipient_phone))
            return notify("error", "An address needs a recipient and a phone number: who receives deliveries there.");
          const same = duplicateOf(row.name, organizations.data ?? [], org?.id);
          if (same) return notify("error", `${same.name} is already an organization, so ${row.name} can't be ${org ? "its name too" : "added again"}.`);
          save.mutate({ row, id: org?.id, label: row.name });
        }}
      >
        <OrganizationNameField
          orgs={organizations.data ?? []}
          defaultValue={org?.name}
          except={org?.id}
          autoFocus
          act={(o) => <Link to={`/organizations/${o.id}`}>Open it</Link>}
        />
        {/* The club's address, optional, with who receives deliveries there: it can be chosen as an order's delivery
            address. With any part of an address, the recipient and phone are needed (the database checks the same). */}
        <fieldset className="stack">
          <legend>
            Address <span className="muted">(optional; with an address, the recipient and phone are needed)</span>
          </legend>
          <div className="field-row">
            <label>
              Recipient
              <input name="recipient_name" maxLength={200} autoComplete="off" defaultValue={org?.recipient_name ?? ""} placeholder="Who receives deliveries there" />
            </label>
            <label>
              Phone
              <input name="recipient_phone" type="tel" maxLength={50} autoComplete="off" defaultValue={org?.recipient_phone ?? ""} placeholder="With the country code" />
            </label>
          </div>
          <AddressInputs
          values={{ address_line1: org?.address_line1, address_line2: org?.address_line2, city: org?.city, postal_code: org?.postal_code, state: org?.state, country: org?.country }}
          />
        </fieldset>
        <FormButtons label={org ? "Save changes" : "Add organization"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding an organization happens in a window over the list (#/organizations/new); it opens the new one's page.
function AddOrganization() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add organization" onClose={() => navigate("/organizations")}>
      <OrganizationForm />
    </Dialog>
  );
}

// Why an organization can't be deleted, or null when it can. The database checks the same (organizations_check_delete):
// no orders that are neither cancelled nor archived, and no club accounts linked to it.
function deleteBlocker(org: Organization) {
  const open = org.open_order_count;
  if (open) return `${org.name} has ${plural(open, "order")} that ${open === 1 ? "isn't" : "aren't"} cancelled or archived, so it can't be deleted.`;
  const accounts = org.account_count;
  if (accounts) return `${org.name} has ${plural(accounts, "club account")} linked to it. Link ${accounts === 1 ? "it" : "them"} to another organization, or delete ${accounts === 1 ? "it" : "them"}, first.`;
  return null;
}

// What else goes, or stays, when the organizations are deleted; for the confirmation.
function deleteConsequences(orgs: Organization[], noteCount: number) {
  const links = orgs.reduce((n, o) => n + o.contacts.length, 0);
  // Only organizations without open orders can be deleted, so all their orders are kept.
  const kept = orgs.reduce((n, o) => n + o.order_count, 0);
  return [
    links > 0 && `${plural(links, "contact link")} will be removed. The contacts themselves are kept.`,
    noteCount > 0 && `${plural(noteCount, "note")} will be deleted.`,
    kept > 0 && `${plural(kept, "cancelled or archived order")} ${kept === 1 ? "is" : "are"} kept, with the organization's name, so ${kept === 1 ? "it" : "they"} can still be found.`,
  ];
}

// Deletes each one in turn, carrying on past a failure, then reports every one that failed.
async function deleteOrganizations(orgs: Organization[]) {
  const failed: string[] = [];
  for (const org of orgs) {
    await deleteRow("organizations", org.id, org.name).catch((error: unknown) => failed.push(error instanceof Error ? error.message : String(error)));
  }
  if (failed.length) throw new Error(failed.join(" "));
}

const distinct = (values: (string | null)[]) =>
  [...new Set(values.filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b));

export function OrganizationsPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  const organizations = useOrganizations();
  const remove = useDbAction({
    tables: ["organizations"],
    run: deleteOrganizations,
    success: (orgs) => `Deleted ${orgs.length === 1 ? orgs[0].name : `${orgs.length} organizations`}.`,
    failure: () => "Some organizations weren't deleted",
  });
  // Country and State filters; "" means all. States only list those in the chosen country.
  const [filters, setFilters] = useUiState("orgFilters", { country: "", state: "" });

  // A selected organization gets its own page; adding one (#/organizations/new) opens a window over the list.
  if (id && id !== "new") {
    return (
      <QueryGate queries={[organizations]}>
        {() => {
          const org = organizations.data!.find((o) => o.id === id);
          return org ? (
            <OrganizationPage org={org} editing={editing} />
          ) : (
            <Missing back="/organizations" backLabel="Organizations" what="organization" />
          );
        }}
      </QueryGate>
    );
  }

  const all = organizations.data ?? [];
  const matchesFilters = (o: Organization) =>
    (!filters.country || o.country === filters.country) && (!filters.state || o.state === filters.state);
  const confirmDelete = async (ids: string[], done: () => void) => {
    const selected = all.filter((o) => ids.includes(o.id));
    const message = deleteManyMessage(
      selected.map((o) => o.name),
      "organizations",
      deleteConsequences(selected, await countNotes("organization_id", ids)),
    );
    if (await ask(message)) remove.mutate(selected, { onSettled: done });
  };

  const countries = distinct(all.map((o) => o.country));
  const states = distinct(all.filter((o) => !filters.country || o.country === filters.country).map((o) => o.state));

  const setCountry = (country: string) =>
    // A state that isn't in the newly chosen country no longer applies.
    setFilters((f) => ({
      country,
      state: f.state && all.some((o) => o.state === f.state && (!country || o.country === country)) ? f.state : "",
    }));

  return (
    <>
      {id === "new" && <AddOrganization />}
      <ListPage
        title="Organizations"
        count={all.length}
        newTo="/organizations/new"
        newLabel="Add"
        deletion={{ nouns: "organizations", busy: remove.isPending, onDelete: confirmDelete }}
        placeholder="Search organizations"
        empty="No organizations yet."
        loading={loadingState([organizations])}
        filters={
          <>
            <select className="filter" aria-label="Filter by country" value={filters.country} onChange={(e) => setCountry(e.target.value)}>
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select
              className="filter"
              aria-label="Filter by state"
              value={filters.state}
              onChange={(e) => setFilters((f) => ({ ...f, state: e.target.value }))}
            >
              <option value="">All states</option>
              {states.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </>
        }
        head={
          <>
            <SortHeader column="name">Name</SortHeader>
            <SortHeader column="state">State</SortHeader>
            <SortHeader column="country">Country</SortHeader>
            <SortHeader column="contact" className="hide-sm">
              Default contact
            </SortHeader>
            <SortHeader column="contacts" className="num" firstDescending>
              Contacts
            </SortHeader>
          </>
        }
        rows={all.map((o) => {
          const def = o.contacts.find((c) => c.is_default);
          return {
            key: o.id,
            to: `/organizations/${o.id}`,
            label: o.name,
            search: `${o.name} ${place(o)}`.toLowerCase(),
            filteredOut: !matchesFilters(o),
            sort: { name: o.name, state: o.state, country: o.country, contact: def ? fullName(def) : null, contacts: o.contacts.length },
            blocker: deleteBlocker(o),
            cells: (
              <>
                <td>
                  <WarningSign missing={failing(organizationChecks(o))} testId={`organization-warning-${o.id}`} />
                  <Link to={`/organizations/${o.id}`} className="strong">
                    {o.name}
                  </Link>
                </td>
                <td>
                  <OrDash>{o.state}</OrDash>
                </td>
                <td>
                  <OrDash>{o.country}</OrDash>
                </td>
                <td className="hide-sm">{def ? fullName(def) : <Dash />}</td>
                <td className="num">{o.contacts.length}</td>
              </>
            ),
          };
        })}
      />
    </>
  );
}

// Full page for one organization. Each section is its own card, so more can be added later.
function OrganizationPage({ org, editing }: { org: Organization; editing: boolean }) {
  const ask = useConfirm();
  const remove = useDeleteRecord("organizations");
  const notes = useNotesAbout("organization_id", org.id);
  const defaultContact = org.contacts.find((c) => c.is_default);
  const blocker = deleteBlocker(org);

  const confirmDelete = async () => {
    const noteCount = notes.data?.length ?? 0;
    if (await ask(deleteMessage(org.name, deleteConsequences([org], noteCount)))) remove.mutate({ id: org.id, label: org.name });
  };

  return (
    <>
      <BackLink to="/organizations">Organizations</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{org.name}</h1>
          <p className="muted">{place(org) || "No location yet"}</p>
        </div>
        {!editing && (
          <>
            <Link to={`/organizations/${org.id}/edit`} className="button">
              Edit
            </Link>
            <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending || Boolean(blocker)} title={blocker ?? undefined}>
              Delete
            </button>
          </>
        )}
      </div>
      {!editing && <MissingInformation checks={organizationChecks(org)} />}
      {/* Full-width blocks, one under the other: details, contacts, orders, notes. */}
      <div className="detail-grid stacked">
        <section className="card section">
          {editing ? (
            <OrganizationForm org={org} />
          ) : (
            <>
              <h2>Details</h2>
              {/* Every field is shown, empty ones as a dash, so it's clear what's missing. */}
              <dl className="details across">
                <div>
                  <dt>Name</dt>
                  <dd>{org.name}</dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>
                    {addressLines(org).length ? (
                      <>
                        {org.recipient_name && <div>{org.recipient_name}</div>}
                        {addressLines(org).map((line) => (
                          <div key={line}>{line}</div>
                        ))}
                        {org.recipient_phone && <div>{org.recipient_phone}</div>}
                      </>
                    ) : (
                      <Dash />
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Default contact</dt>
                  <dd>
                    {defaultContact ? <Link to={`/contacts/${defaultContact.id}`}>{fullName(defaultContact)}</Link> : <Dash />}
                  </dd>
                </div>
                <div>
                  <dt>Added</dt>
                  <dd>{formatDate(org.created_at)}</dd>
                </div>
              </dl>
            </>
          )}
        </section>
        <section className="card section">
          <LinkedContacts owner="organization" ownerId={org.id} contacts={org.contacts} who={org.name} editing={editing} />
        </section>
        <section className="card section">
          <OrganizationOrders org={org} />
        </section>
        <section className="card section">
          <NotesSection subject={{ organization_id: org.id }} />
        </section>
      </div>
    </>
  );
}

function OrganizationOrders({ org }: { org: Organization }) {
  const orders = useOrdersOf("organization_id", org.id);
  const own = orders.data ?? [];
  return (
    <>
      <h2>
        Orders <Count n={own.length} />
      </h2>
      {own.length ? (
        <div className="table-wrap">
          <table className="static">
            <tbody>
              {own.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link to={`/customs/${o.id}`} className="strong mono">
                      {o.margen_order_id}
                    </Link>
                  </td>
                  <td className="mono hide-sm">
                    <OrDash>{o.factory_order_id}</OrDash>
                  </td>
                  <td>
                    <OrderBadge status={o.order_status} />
                  </td>
                  <td>
                    <ProductionBadge status={o.production_status} />
                  </td>
                  <td className="muted num hide-sm">{formatDate(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">{orders.isPending ? "Loading…" : "No orders yet."}</p>
      )}
    </>
  );
}
