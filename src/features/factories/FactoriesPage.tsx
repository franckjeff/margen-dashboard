import { useState } from "react";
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
  Optional,
  ProductionBadge,
  QueryGate,
  loadingState,
} from "../../components/ui";
import { useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { countNotes, useFactories, useNotesAbout, useOrdersOf, type Factory } from "../../data/queries";
import { formatDate, fullName, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { LinkedContacts } from "../contacts/LinkedContacts";
import { NotesSection } from "../notes/NotesSection";
import { useConfirm } from "../../components/Confirm";
import { MissingInformation, WarningSign } from "../../components/Checks";
import { failing } from "../../lib/checks";
import { factoryChecks } from "./checks";

function FactoryForm({ factory }: { factory?: Factory }) {
  const save = useSaveRecord("factories");
  const { notify } = useNotice();
  const back = factory ? `/factories/${factory.id}` : "/factories";
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = { name: v.name, country: orNull(v.country), description: orNull(v.description) };
          if (!row.name) return notify("error", "The factory needs a name.");
          save.mutate({ row, id: factory?.id, label: row.name });
        }}
      >
        <label>
          Name
          <input name="name" required autoFocus autoComplete="off" defaultValue={factory?.name} />
        </label>
        <label>
          <Optional>Country</Optional>
          <input name="country" autoComplete="off" defaultValue={factory?.country ?? ""} />
        </label>
        <label>
          <Optional>Description</Optional>
          <textarea name="description" rows={3} defaultValue={factory?.description ?? ""} placeholder="What they make, how they work…" />
        </label>
        <FormButtons label={factory ? "Save changes" : "Add factory"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding a factory happens in a window over the list (#/factories/new); it opens the new one's page.
function AddFactory() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add factory" onClose={() => navigate("/factories")}>
      <FactoryForm />
    </Dialog>
  );
}

// Why a factory can't be deleted, or null when it can: the database refuses to delete a factory that orders are assigned to.
const deleteBlocker = (f: Factory) =>
  f.order_count ? `${f.name} has ${plural(f.order_count, "order")}, so it can't be deleted. Assign those orders elsewhere first.` : null;

export function FactoriesPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  const factories = useFactories();
  const removeMany = useDeleteRecords("factories", "factories");

  if (id && id !== "new") {
    return (
      <QueryGate queries={[factories]}>
        {() => {
          const factory = factories.data!.find((f) => f.id === id);
          return factory ? (
            <FactoryPage factory={factory} editing={editing} />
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
              Default contact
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
                  <WarningSign missing={failing(factoryChecks(f))} testId={`factory-warning-${f.id}`} />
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

function FactoryPage({ factory, editing }: { factory: Factory; editing: boolean }) {
  const navigate = useNavigate();
  // The contacts open for linking, unlinking and choosing the default from their own section's Edit.
  const [contactsEditing, setContactsEditing] = useState(false);
  const ask = useConfirm();
  const remove = useDeleteRecord("factories");
  const notes = useNotesAbout("factory_id", factory.id);
  const defaultContact = factory.contacts.find((c) => c.is_default);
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
      <MissingInformation checks={factoryChecks(factory)} />
      {/* Full-width blocks, one under the other: details, contacts, orders, notes. */}
      <div className="detail-grid stacked titles-outside">
        <section className="card section half">
          <>
            {/* Edit sits on the section it changes and opens a window over the page. */}
            <div className="section-head">
              <h2>Details</h2>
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
                  <dt>Country</dt>
                  <dd>
                    <OrDash>{factory.country}</OrDash>
                  </dd>
                </div>
                <div>
                  <dt>Default contact</dt>
                  <dd>{defaultContact ? <Link to={`/contacts/${defaultContact.id}`}>{fullName(defaultContact)}</Link> : <Dash />}</dd>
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
          <LinkedContacts
            owner="factory"
            ownerId={factory.id}
            contacts={factory.contacts}
            who={factory.name}
            editing={contactsEditing}
            onToggle={() => setContactsEditing((on) => !on)}
          />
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

// The orders assigned to this factory, newest first.
function FactoryOrders({ factory }: { factory: Factory }) {
  const orders = useOrdersOf("factory_id", factory.id);
  const waiting = loadingState([orders]);
  const own = orders.data ?? [];

  return (
    <>
      <h2>
        Orders <Count n={own.length} />
      </h2>
      {waiting ??
        (own.length ? (
          <div className="table-wrap">
            <table className="static">
              <thead>
                <tr>
                  <th>Order</th>
                  <th className="hide-sm">Factory order ID</th>
                  <th>Order status</th>
                  <th>Production</th>
                </tr>
              </thead>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No orders yet.</p>
        ))}
    </>
  );
}
