import { useState, type ReactNode } from "react";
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
  QueryGate,
  loadingState,
} from "../../components/ui";
import { deleteRow, invalidate, useDbAction, useDeleteRecord, useSaveRecord } from "../../data/mutations";
import { countNotes, useContacts, useNotesAbout, useOrdersOf, useOrganizations, useUsers, type Order, type Organization, type User } from "../../data/queries";
import { SearchSelect } from "../../components/SearchSelect";
import { addressLines, formatDate, fullName, addressMessage, addressMissing, place, plural } from "../../lib/format";
import { Address, AddressFields } from "../contacts/ContactDetails";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { useUiState } from "../../lib/uiState";
import { NotesSection } from "../notes/NotesSection";
import { People, PersonFields, addPerson, letSignIn, personAddressProblem, personFrom, savePersonAddress, signInFor, signInMessage } from "../contacts/People";
import { useQueryClient } from "@tanstack/react-query";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { useConfirm } from "../../components/Confirm";
import { MissingInformation, WarningSign } from "../../components/Checks";
import { failing } from "../../lib/checks";
import { organizationChecks } from "./checks";
import { OrganizationNameField, duplicateOf } from "./duplicates";
import { CURRENCIES, asCurrency, currencyName } from "../prices/pricing";
import { ShipsTo } from "./ShipsTo";
import { CurrentOrders, isCurrent } from "../orders/CurrentOrders";

function OrganizationForm({ org }: { org?: Organization }) {
  const save = useSaveRecord("organizations");
  const organizations = useOrganizations();
  const { notify } = useNotice();
  const back = org ? `/organizations/${org.id}` : "/organizations";
  return (
    <>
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
            currency: asCurrency(v.currency),
          };
          if (!row.name) return notify("error", "The organization needs a name.");
          const missing = addressMissing(v, { recipient: "recipient_name", phone: "recipient_phone" });
          if (missing.length) return notify("error", addressMessage(missing));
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
        {/* The club's address, with who receives deliveries there: it can be chosen as an order's delivery address. The
            database checks the same as the app. */}
        <AddressFields
          values={{
            recipient_name: org?.recipient_name,
            recipient_phone: org?.recipient_phone,
            address_line1: org?.address_line1,
            address_line2: org?.address_line2,
            city: org?.city,
            postal_code: org?.postal_code,
            state: org?.state,
            country: org?.country,
          }}
          recipient={{ name: "recipient_name", phone: "recipient_phone" }}
        />
        {/* What its requests and orders are priced in: changing it changes new orders and orders priced again. */}
        <label>
          Currency
          <select name="currency" defaultValue={org?.currency ?? "USD"}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {currencyName(c)}
              </option>
            ))}
          </select>
          <span className="muted small">Its requests and orders are priced in it. Orders already priced keep their currency until priced again.</span>
        </label>
        <FormButtons label={org ? "Save changes" : "Add organization"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding an organization happens in a window over the list (#/organizations/new), like adding a factory: the
// organization, the person MARGEN deals with there, and whether they (or someone else) can sign in, all at once.
// Behind the scenes that's the organization, a contact who gets its emails, and a Club user linked to that contact.
// It opens the new organization's page.
function AddOrganization() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add organization" onClose={() => navigate("/organizations")}>
      <NewOrganizationForm
        submitLabel="Add organization"
        onCancel={() => navigate("/organizations")}
        onAdded={(id) => navigate(`/organizations/${id}`)}
      />
    </Dialog>
  );
}

// The Add organization form, also used from an order that has no organization (AddOrderOrganization). onAdded gets
// the new organization once it, its person and their sign-in are made.
export function NewOrganizationForm({
  submitLabel,
  onCancel,
  onAdded,
  intro,
}: {
  submitLabel: string;
  onCancel: () => void;
  onAdded: (organizationId: string) => void | Promise<void>;
  intro?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const organizations = useOrganizations();
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState(true);
  const [someoneElse, setSomeoneElse] = useState(false);
  // Step 2: someone new, or someone already in the Dashboard (e.g. a club user who looks after another organization).
  const [existing, setExisting] = useState(false);
  const [picked, setPicked] = useState("");
  const contacts = useContacts();
  const users = useUsers();
  const pickedContact = existing ? contacts.data?.find((c) => c.id === picked) : undefined;
  // Their sign-in, if they have one: a club sign-in then covers this organization too; another kind can't.
  const pickedUser = pickedContact ? users.data?.find((u) => u.contact_id === pickedContact.id && !u.disabled_at) : undefined;

  return (
    <>
      <form
        className="stack add-factory"
        onSubmit={async (event) => {
          const v = formValues(event);
          if (existing && !pickedContact) return notify("error", "Choose who you deal with there, or add someone new.");
          const person = pickedContact
            ? { first_name: pickedContact.first_name, last_name: pickedContact.last_name, email: pickedContact.email ?? "", phone: pickedContact.phone ?? "" }
            : personFrom(v);
          const other = someoneElse ? personFrom(v, "other_") : null;
          // The address's recipient and phone default to the person's.
          if (!v.recipient_name && (v.address_line1 || v.city)) v.recipient_name = `${person.first_name} ${person.last_name}`;
          if (!v.recipient_phone && (v.address_line1 || v.city)) v.recipient_phone = person.phone;
          if (!v.name) return notify("error", "The organization needs a name.");
          const missing = addressMissing(v, { recipient: "recipient_name", phone: "recipient_phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          const personProblem = (pickedContact ? null : personAddressProblem(v)) ?? (someoneElse ? personAddressProblem(v, "other_") : null);
          if (personProblem) return notify("error", personProblem);
          const same = duplicateOf(v.name, organizations.data ?? []);
          if (same) return notify("error", `${same.name} is already an organization, so ${v.name} can't be added again.`);
          setBusy(true);
          try {
            const address = {
              recipient_name: orNull(v.recipient_name),
              recipient_phone: orNull(v.recipient_phone),
              address_line1: orNull(v.address_line1),
              address_line2: orNull(v.address_line2),
              city: orNull(v.city),
              state: orNull(v.state),
              postal_code: orNull(v.postal_code),
              country: orNull(v.country),
            };
            const added = unwrap(await supabase.rpc("add_organization", { name: v.name, address, person: pickedContact ? null : { ...person, address: undefined } })) as {
              organization_id: string;
              contact_id: string;
            };
            if (pickedContact) {
              // Their first person, so they get its emails.
              unwrap(await supabase.from("organization_contacts").insert({ organization_id: added.organization_id, contact_id: pickedContact.id }));
              added.contact_id = pickedContact.id;
            } else await savePersonAddress(added.contact_id, person);
            const name = `${person.first_name} ${person.last_name}`;
            // Who signs in: the person, or someone else, who's added as a person too. A person who already signs in as a club
            // user sees this organization too, through their contact; one with another kind of sign-in can't.
            if (pickedUser && !other) {
              notify(
                "success",
                pickedUser.role === "club"
                  ? `${v.name} is added, with ${name} getting its emails. ${name} already signs in, and now sees ${v.name} too.`
                  : `${v.name} is added, with ${name} getting its emails. ${name} signs in as a ${pickedUser.role} user, so they don't see ${v.name}'s orders.`,
              );
            } else if (signIn) {
              const signer = other ?? person;
              const signerName = `${signer.first_name} ${signer.last_name}`;
              try {
                const owner = { kind: "organization" as const, id: added.organization_id };
                const contactId = other ? await addPerson(owner, other) : added.contact_id;
                if (other) await savePersonAddress(contactId, other);
                const msg = signInMessage(signerName, await letSignIn(owner, contactId, signer));
                notify(msg.kind, `${v.name} is added, with ${name} getting its emails. ${msg.text}`, { keep: msg.kind === "error" });
              } catch (error) {
                notify("error", `${v.name} is added, but ${signerName} couldn't be given a sign-in: ${messageOf(error)}. Use Let them sign in under People.`, { keep: true });
              }
            } else {
              notify("success", `${v.name} is added, with ${name} getting its emails.`);
            }
            // The lists reload in the background: the new organization's page opens straight away.
            void Promise.all([invalidate(queryClient, "organizations"), invalidate(queryClient, "contacts"), invalidate(queryClient, "profiles")]);
            await onAdded(added.organization_id);
          } catch (error) {
            notify("error", `Couldn't add the organization: ${messageOf(error)}`);
          } finally {
            setBusy(false);
          }
        }}
      >
        {intro}
        <h3 className="form-step">
          <span className="step-num">1</span> The organization
        </h3>
        <OrganizationNameField orgs={organizations.data ?? []} autoFocus act={(o) => <Link to={`/organizations/${o.id}`}>Open it</Link>} />
        <AddressFields values={{}} recipient={{ name: "recipient_name", phone: "recipient_phone" }} />
        <h3 className="form-step">
          <span className="step-num">2</span> Who do you deal with there?
        </h3>
        {existing ? (
          <>
            {/* Type a name or email to find them; the list scrolls. */}
            <SearchSelect
              name="existing_contact"
              label={<span className="sr-only">Someone already in the Dashboard</span>}
              emptyLabel="Choose someone already in the Dashboard…"
              options={(contacts.data ?? []).filter((c) => !c.athlete).map((c) => ({ value: c.id, label: fullName(c), hint: c.email ?? undefined }))}
              onChange={setPicked}
            />
            <button type="button" className="link-button small" onClick={() => (setExisting(false), setPicked(""))}>
              Add someone new instead
            </button>
          </>
        ) : (
          <>
            <PersonFields address="copy" />
            <button type="button" className="link-button small" onClick={() => setExisting(true)}>
              Choose someone already in the Dashboard
            </button>
          </>
        )}
        <p className="muted small">They get the organization&apos;s emails: when its orders ship.</p>
        {pickedUser && !someoneElse ? (
          <p className="muted small">
            {pickedUser.role === "club"
              ? `${fullName(pickedContact!)} already signs in to the Dashboard, so they'll see this organization's orders too.`
              : `${fullName(pickedContact!)} signs in as a ${pickedUser.role} user, so they won't see this organization's orders.`}
          </p>
        ) : (
        <label className="check-row">
          <input type="checkbox" checked={signIn} onChange={(e) => setSignIn(e.target.checked)} />
          <span>
            <strong>Let {someoneElse ? "someone" : "them"} sign in to the Dashboard</strong>
            <span className="muted small block">{signInFor("organization")} They get a welcome email with a password.</span>
          </span>
        </label>
        )}
        {signIn && !(pickedUser && !someoneElse) &&
          (someoneElse ? (
            <fieldset className="stack other-person">
              <legend>Who signs in instead</legend>
              <PersonFields prefix="other_" address="copy" />
              <button type="button" className="link-button small" onClick={() => setSomeoneElse(false)}>
                The person above signs in
              </button>
            </fieldset>
          ) : (
            <button type="button" className="link-button small" onClick={() => setSomeoneElse(true)}>
              Someone else signs in instead
            </button>
          ))}
        <div className="form-actions">
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "Adding…" : submitLabel}
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </>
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
  // For the "Sign-in" check and People: who can sign in for each organization.
  const users = useUsers();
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
            <OrganizationPage org={org} editing={editing} users={users.data} />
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
              Gets the emails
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
                  <WarningSign missing={failing(organizationChecks(o, users.data))} testId={`organization-warning-${o.id}`} />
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
function OrganizationPage({ org, editing, users }: { org: Organization; editing: boolean; users?: User[] }) {
  const ask = useConfirm();
  const remove = useDeleteRecord("organizations");
  const notes = useNotesAbout("organization_id", org.id);
  const blocker = deleteBlocker(org);
  const navigate = useNavigate();

  const confirmDelete = async () => {
    const noteCount = notes.data?.length ?? 0;
    if (await ask(deleteMessage(org.name, deleteConsequences([org], noteCount)))) remove.mutate({ id: org.id, label: org.name });
  };

  const orders = useOrdersOf("organization_id", org.id);
  const own = orders.data ?? [];
  const current = own.filter(isCurrent);
  const past = own.filter((o) => !isCurrent(o));
  const emails = org.contacts.find((c) => c.is_default);
  const address = addressLines(org);
  const editTo = `/organizations/${org.id}/edit`;
  const edit = (what: string) => (
    <Link to={editTo} aria-label={`Edit ${what}`}>
      Edit
    </Link>
  );

  return (
    <div className="record-page">
      <BackLink to="/organizations">Organizations</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{org.name}</h1>
          <p className="muted">{place(org) || "No location yet"}</p>
        </div>
        <div className="page-actions">
          {/* Opens New order with this organization chosen. */}
          <Link to={`/order?organization=${org.id}`} className="button primary">
            Create an order
          </Link>
          <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending || Boolean(blocker)} title={blocker ?? undefined}>
            Delete
          </button>
        </div>
      </div>
      <MissingInformation checks={organizationChecks(org, users)} />
      <section className="card" aria-label="Current orders and details">
        <div className="record-top">
          <div className="fact-head">
            <h3>Current orders</h3>
            {current.length > 0 && <span className="muted">{plural(current.length, "order")}</span>}
          </div>
          {loadingState([orders]) ?? (current.length ? <CurrentOrders orders={current} about={(o) => o.factory?.name ?? "No factory yet"} /> : <p className="muted">No orders being made right now.</p>)}
        </div>
        <div className="record-facts">
          <div>
            <div className="fact-head">
              <h3>Details</h3>
              {edit("details")}
            </div>
            <dl className="facts">
              <div>
                <dt>Currency</dt>
                <dd>{currencyName(asCurrency(org.currency))}</dd>
              </div>
              <div>
                <dt>Gets the emails</dt>
                <dd>{emails ? <Link to={`/contacts/${emails.id}`}>{fullName(emails)}</Link> : <span className="muted">Nobody yet</span>}</dd>
              </div>
              <div>
                <dt>Added</dt>
                <dd>{formatDate(org.created_at)}</dd>
              </div>
            </dl>
          </div>
          <div>
            <div className="fact-head">
              <h3>Address</h3>
              {edit("address")}
            </div>
            <Address of={org} lines={address} />
          </div>
          <div>
            <ShipsTo organizationId={org.id} canEdit fact />
          </div>
        </div>
      </section>
      <div className="record-row">
        <section className="card section">
          <People owner={{ kind: "organization", id: org.id, name: org.name, contacts: org.contacts }} users={users} />
        </section>
        <section className="card section">
          <NotesSection subject={{ organization_id: org.id }} />
        </section>
      </div>
      <section className="card section">
        <PastOrders orders={past} loading={orders.isPending} />
      </section>
      {editing && (
        <Dialog title="Edit organization" onClose={() => navigate(`/organizations/${org.id}`)}>
          <OrganizationForm org={org} />
        </Dialog>
      )}
    </div>
  );
}

// Its shipped, cancelled and archived orders, newest first.
function PastOrders({ orders, loading }: { orders: Order[]; loading: boolean }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <h2>
        Past orders {!loading && <Count n={orders.length} />}
      </h2>
      {orders.length ? (
        <div className="table-wrap">
          <table className="static">
            <tbody>
              {(all ? orders : orders.slice(0, 10)).map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link to={`/customs/${o.id}`} className="strong">
                      {o.margen_order_id}
                    </Link>
                  </td>
                  <td className="hide-sm">
                    <OrDash>{o.factory_order_id}</OrDash>
                  </td>
                  <td>
                    <OrderBadge status={o.order_status} />
                  </td>
                  <td className="muted num hide-sm">{formatDate(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">{loading ? "Loading…" : "None yet. Shipped, cancelled and archived orders show here."}</p>
      )}
      {!all && orders.length > 10 && (
        <button type="button" className="link-button" onClick={() => setAll(true)}>
          Show all {orders.length}
        </button>
      )}
    </>
  );
}
