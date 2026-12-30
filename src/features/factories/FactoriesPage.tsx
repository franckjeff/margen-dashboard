import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import {
  BackLink,
  Dash,
  FormButtons,
  Missing,
  Needed,
  OrDash,
  Optional,
  QueryGate,
  loadingState,
} from "../../components/ui";
import { invalidate, useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { countNotes, useFactories, useFactoryOrderCounts, useNotesAbout, useUsers, type Factory, type User } from "../../data/queries";
import { addressLines, addressMessage, addressMissing, formatDate, fullName, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { AddressFields } from "../contacts/ContactDetails";
import { FACTORY_EMAIL_REQUIRED, People, PersonFields, addPerson, letSignIn, personAddressProblem, personFrom, savePersonAddress, signInFor, signInMessage, typedEmail } from "../contacts/People";
import { useQueryClient } from "@tanstack/react-query";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { NotesSection } from "../notes/NotesSection";
import { useConfirm } from "../../components/Confirm";
import { MissingInformation, WarningSign } from "../../components/Checks";
import { failing } from "../../lib/checks";
import { factoryChecks } from "./checks";
import { FactoryRecordFlow } from "../dashboard/OrderFlow";

// The factory's address fields, from a form's values: a recipient and phone are needed once there's an address.
const addressFrom = (v: Record<string, string>) => ({
  recipient_name: orNull(v.recipient_name),
  recipient_phone: orNull(v.recipient_phone),
  address_line1: orNull(v.address_line1),
  address_line2: orNull(v.address_line2),
  city: orNull(v.city),
  state: orNull(v.state),
  postal_code: orNull(v.postal_code),
});

// The factory's own fields: name, country, description and address. Shared by Add factory and Edit factory.
function FactoryFields({ factory }: { factory?: Factory }) {
  return (
    <>
      <label>
        <Needed>Name</Needed>
        <input name="name" required autoFocus autoComplete="off" defaultValue={factory?.name} />
      </label>
      <label>
        <Optional>Description</Optional>
        <textarea name="description" rows={2} defaultValue={factory?.description ?? ""} placeholder="What they make, how they work…" />
      </label>
      <label>
        <Needed>What it sends to agree to an order</Needed>
        <select name="order_document" defaultValue={factory?.order_document ?? "pi"}>
          <option value="pi">PI (proforma invoice)</option>
          <option value="job_sheet">Job sheet</option>
        </select>
      </label>
      {/* Where to send samples, artwork or paperwork. The database checks the same as the app. */}
      <AddressFields
        values={{
          recipient_name: factory?.recipient_name,
          recipient_phone: factory?.recipient_phone,
          address_line1: factory?.address_line1,
          address_line2: factory?.address_line2,
          city: factory?.city,
          postal_code: factory?.postal_code,
          state: factory?.state,
          country: factory?.country,
        }}
        recipient={{ name: "recipient_name", phone: "recipient_phone" }}
      />
    </>
  );
}

function FactoryForm({ factory }: { factory: Factory }) {
  const save = useSaveRecord("factories");
  const { notify } = useNotice();
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        const v = formValues(event);
        const row = { name: v.name, country: orNull(v.country), description: orNull(v.description), order_document: v.order_document, ...addressFrom(v) };
        if (!row.name) return notify("error", "The factory needs a name.");
        const missing = addressMissing(v, { recipient: "recipient_name", phone: "recipient_phone" });
        if (missing.length) return notify("error", addressMessage(missing));
        save.mutate({ row, id: factory.id, label: row.name });
      }}
    >
      <FactoryFields factory={factory} />
      <FormButtons label="Save changes" cancel={`/factories/${factory.id}`} busy={save.isPending} />
    </form>
  );
}

// Adding a factory happens in a window over the list (#/factories/new): the factory, the person MARGEN deals with
// there, and whether they (or someone else) can sign in, all at once. Behind the scenes that's the factory, a contact
// who gets its emails, and a Factory user linked to that contact. It opens the new factory's page.
function AddFactory() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState(true);
  const [someoneElse, setSomeoneElse] = useState(false);
  const [email, setEmail] = useState("");
  // Signing in takes an email.
  const canSignIn = FACTORY_EMAIL_REQUIRED || someoneElse || email !== "";

  return (
    <Dialog title="Add factory" onClose={() => navigate("/factories")}>
      <form
        className="stack add-factory"
        onInput={(event) => setEmail(typedEmail(event.currentTarget))}
        onSubmit={async (event) => {
          const v = formValues(event);
          const person = personFrom(v);
          const other = someoneElse ? personFrom(v, "other_") : null;
          // The address's recipient and phone default to the person's.
          if (!v.recipient_name && (v.address_line1 || v.city)) v.recipient_name = `${person.first_name} ${person.last_name}`;
          if (!v.recipient_phone && (v.address_line1 || v.city)) v.recipient_phone = person.phone;
          if (!v.name) return notify("error", "The factory needs a name.");
          const missing = addressMissing(v, { recipient: "recipient_name", phone: "recipient_phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          const personProblem = personAddressProblem(v) ?? (someoneElse ? personAddressProblem(v, "other_") : null);
          if (personProblem) return notify("error", personProblem);
          setBusy(true);
          try {
            const added = unwrap(
              await supabase.rpc("add_factory", {
                name: v.name,
                country: v.country ?? "",
                description: v.description ?? "",
                address: addressFrom(v),
                person: { ...person, address: undefined },
              }),
            ) as { factory_id: string; contact_id: string };
            // New factories send a PI unless told otherwise.
            if (v.order_document !== "pi")
              unwrap(await supabase.from("factories").update({ order_document: v.order_document }).eq("id", added.factory_id).select("id"));
            await savePersonAddress(added.contact_id, person);
            const name = `${person.first_name} ${person.last_name}`;
            const isAdded = person.email ? `${v.name} is added, with ${name} getting its emails.` : `${v.name} is added. It gets no emails until ${name} has an email address.`;
            // Who signs in: the person, or someone else, who's added as a person too.
            if (signIn && canSignIn) {
              const signer = other ?? person;
              const signerName = `${signer.first_name} ${signer.last_name}`;
              try {
                const owner = { kind: "factory" as const, id: added.factory_id };
                const contactId = other ? await addPerson(owner, other) : added.contact_id;
                if (other) await savePersonAddress(contactId, other);
                const msg = signInMessage(signerName, await letSignIn(owner, contactId, signer));
                notify(msg.kind, `${isAdded} ${msg.text}`, { keep: msg.kind === "error" });
              } catch (error) {
                notify("error", `${v.name} is added, but ${signerName} couldn't be given a sign-in: ${messageOf(error)}. Use Let them sign in under People.`, { keep: true });
              }
            } else {
              notify("success", isAdded);
            }
            // The lists reload in the background: the new factory's page opens straight away.
            void Promise.all([invalidate(queryClient, "factories"), invalidate(queryClient, "contacts"), invalidate(queryClient, "profiles")]);
            navigate(`/factories/${added.factory_id}`);
          } catch (error) {
            notify("error", `Couldn't add the factory: ${messageOf(error)}`);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3 className="form-step">
          <span className="step-num">1</span> The factory
        </h3>
        <FactoryFields />
        <h3 className="form-step">
          <span className="step-num">2</span> Who do you deal with there?
        </h3>
        <PersonFields address="copy" emailRequired={FACTORY_EMAIL_REQUIRED} />
        <p className="muted small">
          They get the factory&apos;s emails: new orders and notes from MARGEN.{!FACTORY_EMAIL_REQUIRED && " Without an email, the factory gets none."}
        </p>
        <label className="check-row">
          <input type="checkbox" checked={signIn && canSignIn} disabled={!canSignIn} onChange={(e) => setSignIn(e.target.checked)} />
          <span>
            <strong>Let {someoneElse ? "someone" : "them"} sign in to the Dashboard</strong>
            <span className="muted small block">{canSignIn ? `${signInFor("factory")} They get a welcome email with a password.` : "They need an email to sign in."}</span>
          </span>
        </label>
        {signIn &&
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
            {busy ? "Adding…" : "Add factory"}
          </button>
          <button type="button" onClick={() => navigate("/factories")}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// Why a factory can't be deleted, or null when it can: the database refuses to delete a factory that orders are assigned to.
const deleteBlocker = (f: Factory) =>
  f.order_count ? `${f.name} has ${plural(f.order_count, "order")}, so it can't be deleted. Assign those orders elsewhere first.` : null;

export function FactoriesPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  const factories = useFactories();
  // For the "User" check: whether each factory has someone who can sign in.
  const users = useUsers();
  const removeMany = useDeleteRecords("factories", "factories");

  if (id && id !== "new") {
    return (
      <QueryGate queries={[factories]}>
        {() => {
          const factory = factories.data!.find((f) => f.id === id);
          return factory ? (
            <FactoryPage factory={factory} editing={editing} users={users.data} />
          ) : (
            <Missing back="/factories" backLabel="Factories" what="factory" />
          );
        }}
      </QueryGate>
    );
  }

  const all = factories.data ?? [];
  return (
    <>
      {id === "new" && <AddFactory />}
      <ListPage
        title="Factories"
        count={all.length}
        newTo="/factories/new"
        newLabel="Add"
        placeholder="Search factories"
        loading={loadingState([factories])}
        deletion={{
          nouns: "factories",
          busy: removeMany.isPending,
          onDelete: async (ids, done) => {
            const picked = all.filter((f) => ids.includes(f.id));
            const noteCount = await countNotes("factory_id", ids);
            const links = picked.reduce((n, f) => n + f.contacts.length, 0);
            const message = deleteManyMessage(picked.map((f) => f.name), "factories", [
              links > 0 && `${plural(links, "contact link")} will be removed. The contacts themselves are kept.`,
              noteCount > 0 && `${plural(noteCount, "note")} will be deleted too.`,
            ]);
            if (await ask(message)) removeMany.mutate(picked.map((f) => ({ id: f.id, label: f.name })), { onSettled: done });
          },
        }}
        head={
          <>
            <SortHeader column="name">Name</SortHeader>
            <SortHeader column="contact" className="hide-sm">
              Gets the emails
            </SortHeader>
            <SortHeader column="country" className="hide-sm">
              Country
            </SortHeader>
            <SortHeader column="open" className="num" firstDescending>
              Open orders
            </SortHeader>
            <SortHeader column="all" className="num hide-sm" firstDescending>
              All orders
            </SortHeader>
          </>
        }
        rows={all.map((f) => {
          const def = f.contacts.find((c) => c.is_default);
          return {
            key: f.id,
            to: `/factories/${f.id}`,
            label: f.name,
            sort: { name: f.name, contact: def ? fullName(def) : null, country: f.country, open: f.open_order_count, all: f.order_count },
            blocker: deleteBlocker(f),
            search: `${f.name} ${f.contacts.map(fullName).join(" ")} ${f.country ?? ""} ${f.description ?? ""}`.toLowerCase(),
            cells: (
              <>
                <td>
                  <WarningSign missing={failing(factoryChecks(f, users.data))} testId={`factory-warning-${f.id}`} />
                  <Link to={`/factories/${f.id}`} className="strong">
                    {f.name}
                  </Link>
                </td>
                <td className="hide-sm">{def ? fullName(def) : <Dash />}</td>
                <td className="hide-sm">
                  <OrDash>{f.country}</OrDash>
                </td>
                <td className="num">{f.open_order_count || <Dash />}</td>
                <td className="num hide-sm">{f.order_count || <Dash />}</td>
              </>
            ),
          };
        })}
      />
    </>
  );
}

function FactoryPage({ factory, editing, users }: { factory: Factory; editing: boolean; users?: User[] }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const remove = useDeleteRecord("factories");
  const notes = useNotesAbout("factory_id", factory.id);
  // Delete is greyed out, saying why.
  const blocker = deleteBlocker(factory);

  const confirmDelete = async () => {
    const noteCount = notes.data?.length ?? 0;
    const message = deleteMessage(factory.name, [noteCount > 0 && `Its ${plural(noteCount, "note")} will be deleted too.`]);
    if (await ask(message)) remove.mutate({ id: factory.id, label: factory.name });
  };

  return (
    <>
      <BackLink to="/factories">Factories</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{factory.name}</h1>
          <p className="muted">{factory.country || "No country yet"}</p>
        </div>
        <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending || Boolean(blocker)} title={blocker ?? undefined}>
          Delete
        </button>
      </div>
      <MissingInformation checks={factoryChecks(factory, users)} />
      {/* Full-width blocks, one under the other: details, contacts, orders, notes. */}
      <div className="detail-grid stacked titles-outside">
        <section className="card section half">
          <>
            {/* Edit sits on the section it changes and opens a window over the page. */}
            <div className="section-head">
              <h2>Factory details</h2>
              <Link to={`/factories/${factory.id}/edit`} className="button small">
                Edit
              </Link>
            </div>
              {/* Every field is shown, empty ones as a dash, so it's clear what's missing. */}
              <dl className="details across">
                <div>
                  <dt>Name</dt>
                  <dd>{factory.name}</dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>
                    {addressLines(factory).length ? (
                      <>
                        {factory.recipient_name && <div>{factory.recipient_name}</div>}
                        {addressLines(factory).map((line) => (
                          <div key={line}>{line}</div>
                        ))}
                        {factory.recipient_phone && <div>{factory.recipient_phone}</div>}
                      </>
                    ) : (
                      <OrDash>{factory.country}</OrDash>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Agrees to orders with</dt>
                  <dd>{factory.order_document === "job_sheet" ? "A job sheet" : "A PI"}</dd>
                </div>
                <div>
                  <dt>Description</dt>
                  <dd>{factory.description ? <p className="notes">{factory.description}</p> : <Dash />}</dd>
                </div>
                <div>
                  <dt>Added</dt>
                  <dd>{formatDate(factory.created_at)}</dd>
                </div>
              </dl>
          </>
        </section>
        <section className="card section half">
          <People owner={{ kind: "factory", id: factory.id, name: factory.name, contacts: factory.contacts }} users={users} />
        </section>
        <section className="card section">
          <FactoryOrders factory={factory} />
        </section>
        <section className="card section">
          <NotesSection subject={{ factory_id: factory.id }} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit factory" onClose={() => navigate(`/factories/${factory.id}`)}>
          <FactoryForm factory={factory} />
        </Dialog>
      )}
    </>
  );
}

// How many of this factory's orders are at each status, like the Dashboard's Orders by status, counting only the
// orders assigned to it.
function FactoryOrders({ factory }: { factory: Factory }) {
  // Counted by the database, so the page doesn't load every order the factory has.
  const counts = useFactoryOrderCounts(factory.id);
  const waiting = loadingState([counts]);

  return (
    <>
      <div className="section-head">
        <h2>Orders by status</h2>
        <span className="muted small">Archived orders aren&apos;t counted.</span>
      </div>
      {waiting ?? (counts.data?.orders ? <FactoryRecordFlow factoryId={factory.id} counts={counts.data} /> : <p className="empty">No orders yet.</p>)}
    </>
  );
}
