import { Link, useNavigate, useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { Optional, Count, EmailInput, FormButtons, OrDash, loadingState, Needed } from "../../components/ui";
import { expectRows, useDbAction } from "../../data/mutations";
import { useMyContacts, type MyContact } from "../../data/queries";
import { fullName, addressMissing, addressMessage } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { isBusyWith, useLinkActions, type LinkOwner } from "../organizations/links";
import { ContactDetailsFields, Phone } from "./ContactDetails";
import { contactDetailsRow, type ContactDetails } from "./details";
import { useConfirm } from "../../components/Confirm";
import { ShipsTo, useMyOrganizations } from "../organizations/ShipsTo";
import { MyDetails, MyFactory } from "../factories/MyFactory";
import { FACTORY_EMAIL_REQUIRED } from "./People";

type Fields = { first_name: string; last_name: string; email: string | null } & ContactDetails;

// Adds a contact (linked to the user's own factory or organization by the database), or saves one.
function ContactForm({ contact }: { contact?: MyContact }) {
  const navigate = useNavigate();
  const { role } = useSignedIn();
  const emailRequired = role !== "factory" || FACTORY_EMAIL_REQUIRED;
  // A club user with several organizations adds a contact from one of them (#/my-organization/new?organization=<id>).
  const [params] = useSearchParams();
  const { notify } = useNotice();
  const save = useDbAction({
    tables: ["contacts", "factory_contacts", "organization_contacts"],
    run: async (f: Fields) => {
      // A new contact is added and linked by the database first, then given its phone and addresses.
      const id = contact
        ? contact.id
        : unwrap(
            await supabase.rpc("add_my_contact", {
              first_name: f.first_name,
              last_name: f.last_name,
              email: f.email ?? undefined,
              organization: params.get("organization") ?? undefined,
            }),
          );
      expectRows(
        unwrap(await supabase.from("contacts").update(f).eq("id", id).select("id")),
        "The contact wasn't saved. You may not have permission.",
      );
    },
    // The notice is kept through the move back to the list.
    success: (f) => {
      notify("success", contact ? `Saved ${fullName(f)}.` : `Added ${fullName(f)}.`, { keep: true });
      navigate(contactsBase(role));
      return undefined;
    },
    failure: () => (contact ? "Couldn't save the contact" : "Couldn't add the contact"),
  });

  const form = (
    <form
      className="stack"
      onSubmit={(event) => {
        const v = formValues(event);
        if (!v.first_name || !v.last_name) return notify("error", "The contact needs a first and last name.");
        if (!v.email?.trim() && emailRequired) return notify("error", "The contact needs an email: it's where the app sends their emails.");
        const missing = addressMissing(v, { recipient: null, phone: "phone" });
        if (missing.length) return notify("error", addressMessage(missing));
        save.mutate({ first_name: v.first_name, last_name: v.last_name, email: v.email.toLowerCase() || null, ...contactDetailsRow(v) });
      }}
    >
      <div className="field-row">
        <label>
          <Needed>First name</Needed>
          <input name="first_name" required autoFocus autoComplete="off" defaultValue={contact?.first_name} />
        </label>
        <label>
          <Needed>Last name</Needed>
          <input name="last_name" required autoComplete="off" defaultValue={contact?.last_name} />
        </label>
      </div>
      <label>
        {emailRequired ? <Needed>Email</Needed> : <Optional>Email</Optional>}
        <EmailInput name="email" required={emailRequired} autoComplete="off" defaultValue={contact?.email ?? ""} placeholder="Where the app sends this contact's emails" />
      </label>
      <ContactDetailsFields contact={contact} />
      <FormButtons label={contact ? "Save changes" : "Add contact"} cancel={contactsBase(role)} busy={save.isPending} />
    </form>
  );

  // Adding and editing a contact both happen in a window over the list.
  return (
    <Dialog title={contact ? `Edit ${fullName(contact)}` : "Add contact"} onClose={() => navigate(contactsBase(role))}>
      {form}
    </Dialog>
  );
}

// Factory and club users: the people at their own factory or organization. The one who gets the emails (the default contact)
// gets the app's emails about their orders. Admins manage contacts from the Contacts page instead.
// Where a factory or club user's contacts are: on My factory for factory users, on My organization for club users.
const contactsBase = (role: string) => (role === "factory" ? "/my-factory" : "/my-organization");

export function MyContactsPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  const { role } = useSignedIn();
  const contacts = useMyContacts(role);
  const { makeDefault, unlink } = useLinkActions();
  const owner: LinkOwner = role === "factory" ? "factory" : "organization";
  const yours = role === "factory" ? "your factory" : "your organization";
  const all = contacts.data ?? [];
  const editingContact = editing ? all.find((c) => c.id === id) : undefined;
  const myOrganizations = useMyOrganizations(role === "club");
  const organizations = myOrganizations.data ?? [];
  const base = contactsBase(role);
  const factory = role === "factory";

  const confirmUnlink = async (c: MyContact) => {
    const extra = c.is_default ? " They get the emails, so choose someone else to get them." : "";
    if (await ask(`Remove ${fullName(c)} from ${yours}'s contacts?${extra}`)) {
      unlink.mutate({ owner, owner_id: c.owner_id, contact_id: c.id });
    }
  };

  // My factory or My organization, laid out like the other record pages: the factory's details (which its users change,
  // apart from its name) or where the organization's orders ship, then its contacts.
  const list = (rows: MyContact[]) => (
    <>
      {loadingState([contacts]) ??
        (rows.length ? (
          <table className="static">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th className="hide-sm">Phone</th>
                <th>Gets emails</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const l = { owner, owner_id: c.owner_id, contact_id: c.id };
                return (
                  <tr key={c.id}>
                    <td className="strong">{fullName(c)}</td>
                    <td>
                      <OrDash>{c.email}</OrDash>
                    </td>
                    <td className="hide-sm">
                      <Phone contact={c} />
                    </td>
                    <td>
                      {c.is_default ? (
                        <span className="badge">Gets the emails</span>
                      ) : (
                        <button type="button" className="ghost small" disabled={isBusyWith(makeDefault, l)} onClick={() => makeDefault.mutate(l)}>
                          Give them the emails
                        </button>
                      )}
                    </td>
                    <td className="row-actions">
                      <Link to={`${base}/${c.id}/edit`} className="button ghost small">
                        Edit
                      </Link>
                      <button type="button" className="ghost small" disabled={isBusyWith(unlink, l)} onClick={() => confirmUnlink(c)}>
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="empty">
            No contacts yet.
          </p>
        ))}
    </>
  );
  // Who gets the emails for one factory or organization (`who`: "your factory", or the organization's name).
  const hint = (rows: MyContact[], who: string) => {
    const def = rows.find((c) => c.is_default);
    return (
    <p className="muted small hint">
      {def
        ? def.email
          ? `The app's emails for ${who} go to ${fullName(def)} (${def.email}).`
          : `${fullName(def)} gets the emails but has no email address, so ${who} gets none. Add one with Edit.`
        : `Choose who gets the app's emails for ${who}, with Give them the emails.`}{" "}
      {role === "factory" ? "The app emails when an order is assigned to your factory." : "The app emails when one of your orders ships."}
    </p>
    );
  };

  return (
    <>
      <div className="page-head">
        <h1>{factory ? "My factory" : "My organization"}</h1>
      </div>
      {id === "new" && <ContactForm />}
      {editingContact && <ContactForm key={editingContact.id} contact={editingContact} />}
      {factory ? (
        <div className="detail-grid stacked titles-outside">
          <section className="card section">
            <MyFactory />
          </section>
          <section className="card section">
            <div className="section-head">
              <h2>
                Contacts <Count n={all.length} />
              </h2>
              <Link to={`${base}/new`} className="button small">
                Add contact
              </Link>
            </div>
            {list(all)}
            {hint(all, yours)}
          </section>
        </div>
      ) : (
        // A club user can belong to several organizations: each gets its details, where its orders ship and its contacts.
        organizations.map((org) => {
          const rows = all.filter((c) => c.owner_id === org.id);
          const several = organizations.length > 1;
          return (
            <div key={org.id} className="detail-grid stacked titles-outside my-organization">
              {several && <h2 className="my-organization-name">{org.name}</h2>}
              <section className="card section half">
                <MyDetails kind="organization" id={org.id} />
              </section>
              <section className="card section half">
                <ShipsTo organizationId={org.id} canEdit yours />
              </section>
              <section className="card section">
                <div className="section-head">
                  <h2>
                    Contacts <Count n={rows.length} />
                  </h2>
                  <Link to={several ? `${base}/new?organization=${org.id}` : `${base}/new`} className="button small">
                    Add contact
                  </Link>
                </div>
                {list(rows)}
                {hint(rows, several ? org.name : yours)}
              </section>
            </div>
          );
        })
      )}
    </>
  );
}
