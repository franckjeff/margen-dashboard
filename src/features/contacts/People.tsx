import { useState } from "react";
import { Link } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog } from "../../components/Dialog";
import { SearchSelect } from "../../components/SearchSelect";
import { useNotice } from "../../components/Notice";
import { Count, EmailInput, Needed, OrDash, Optional } from "../../components/ui";
import { createUser, manageUser, type Created } from "../../data/createUser";
import { invalidate } from "../../data/mutations";
import { useContacts, type LinkedContact, type User } from "../../data/queries";
import { addressMissing, fullName } from "../../lib/format";
import { formValues } from "../../lib/forms";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { isBusyWith, useLinkActions } from "../organizations/links";
import { AddressInputs } from "./ContactDetails";

// The people of a factory or an organization: everyone MARGEN deals with there (its contacts), who gets its emails (its
// default contact, in the database) and who can sign in (a Factory or Club user linked to that contact). Admins don't need to know
// these are different records: they add a person, and tick whether they can sign in. Factories and organizations work
// the same way; only the words and the kind of sign-in differ.

// Whose people: a factory or an organization, with its linked contacts.
export type PeopleOwner = { kind: "factory" | "organization"; id: string; name: string; contacts: LinkedContact[] };

const KIND = {
  factory: {
    links: "factory_contacts",
    column: "factory_id",
    role: "factory",
    signInFor: "To see the factory's orders, upload job sheets and update their status.",
  },
  organization: {
    links: "organization_contacts",
    column: "organization_id",
    role: "club",
    signInFor: "To submit orders and follow the club's orders.",
  },
} as const;
export const signInFor = (kind: PeopleOwner["kind"]) => KIND[kind].signInFor;

// A person's own address, as on their contact page: deliveries to them use their phone.
const ADDRESS = ["address_line1", "address_line2", "city", "state", "postal_code", "country"] as const;
type Address = Record<(typeof ADDRESS)[number], string | null>;

export type Person = { first_name: string; last_name: string; email: string; phone: string; address?: Address | null };

// For now a person at a factory can be added without an email (temporary, 2026-12-30). To require it again, set this to
// true and undo the factory_person_email_optional migration.
export const FACTORY_EMAIL_REQUIRED = false;
// What's typed as the first person's email in a form, to follow it as it changes.
export const typedEmail = (form: HTMLFormElement) => (form.elements.namedItem("email") as HTMLInputElement | null)?.value.trim() ?? "";

// The name, email and phone of a person, as typed in a form. prefix: for a second person in the same form.
// address: also offer their own address; "copy" when the form has an address above it to copy.
export function PersonFields({
  prefix = "",
  autoFocus = false,
  address,
  emailRequired = true,
}: {
  prefix?: string;
  autoFocus?: boolean;
  address?: true | "copy";
  emailRequired?: boolean;
}) {
  return (
    <>
      <div className="field-row">
        <label>
          <Needed>First name</Needed>
          <input name={`${prefix}first_name`} required autoComplete="off" autoFocus={autoFocus} maxLength={100} />
        </label>
        <label>
          <Needed>Last name</Needed>
          <input name={`${prefix}last_name`} required autoComplete="off" maxLength={100} />
        </label>
      </div>
      <div className="field-row">
        <label>
          {emailRequired ? <Needed>Email</Needed> : <Optional>Email</Optional>}
          <EmailInput name={`${prefix}email`} required={emailRequired} />
        </label>
        <label>
          <Optional>Phone</Optional>
          <input name={`${prefix}phone`} type="tel" autoComplete="off" maxLength={50} placeholder="With the country code" />
        </label>
      </div>
      {address && <PersonAddress prefix={prefix} copy={address === "copy"} />}
    </>
  );
}

// A person's own address, folded away until asked for. Its fields are named person_address_line1 and so on.
function PersonAddress({ prefix, copy }: { prefix: string; copy: boolean }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  // Remounts the fields with the copied values.
  const [copies, setCopies] = useState(0);
  if (!open)
    return (
      <button type="button" className="link-button small" onClick={() => setOpen(true)}>
        Add their address
      </button>
    );
  return (
    <fieldset className="stack address-fields">
      <legend>
        Their address <span className="muted">(optional)</span>
      </legend>
      <p className="muted small">
        Deliveries to them use the phone above.{" "}
        {copy && (
          <button
            type="button"
            className="link-button small"
            onClick={(e) => {
              const form = e.currentTarget.form;
              const from = (f: string) => (form?.elements.namedItem(f) as HTMLInputElement | null)?.value ?? "";
              setValues(Object.fromEntries(ADDRESS.map((f) => [`${prefix}person_${f}`, from(f)])));
              setCopies((n) => n + 1);
            }}
          >
            Same as the address above
          </button>
        )}
      </p>
      <AddressInputs key={copies} prefix={`${prefix}person_`} values={values} />
      <p className="muted small">* Needed once there&apos;s an address, with the phone above.</p>
      <button type="button" className="link-button small" onClick={() => (setOpen(false), setValues({}))}>
        No address for them
      </button>
    </fieldset>
  );
}

// What's missing from a person's own address, as a message, or null when it's complete or empty.
export function personAddressProblem(v: Record<string, string>, prefix = ""): string | null {
  const missing = addressMissing(v, { prefix: `${prefix}person_`, recipient: null, phone: `${prefix}phone` });
  return missing.length ? `Their address needs their ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}: add ${missing.length > 1 ? "them" : "it"}.` : null;
}

export const personFrom = (v: Record<string, string>, prefix = ""): Person => ({
  first_name: (v[`${prefix}first_name`] ?? "").trim(),
  last_name: (v[`${prefix}last_name`] ?? "").trim(),
  email: (v[`${prefix}email`] ?? "").trim().toLowerCase(),
  phone: (v[`${prefix}phone`] ?? "").trim(),
  address: ADDRESS.some((f) => v[`${prefix}person_${f}`]?.trim())
    ? (Object.fromEntries(ADDRESS.map((f) => [f, v[`${prefix}person_${f}`]?.trim() || null])) as Address)
    : null,
});

// Saves a person's own address on their contact, when one was typed.
export async function savePersonAddress(contactId: string, p: Person) {
  if (p.address) unwrap(await supabase.from("contacts").update(p.address).eq("id", contactId));
}

// Adds a person to a factory or organization: links the contact with that email if there is one, else adds them.
// Gives the contact.
export async function addPerson(owner: Pick<PeopleOwner, "kind" | "id">, p: Person): Promise<string> {
  const person = { first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone };
  if (owner.kind === "factory") return unwrap(await supabase.rpc("add_factory_person", { factory_id: owner.id, ...person }));
  return unwrap(await supabase.rpc("add_organization_person", { organization_id: owner.id, ...person }));
}

// Gives a person a sign-in: a Factory user for a factory, a Club user for an organization, linked to their contact.
export const letSignIn = (owner: Pick<PeopleOwner, "kind" | "id">, contactId: string, p: Pick<Person, "first_name" | "last_name" | "email">): Promise<Created> =>
  createUser({
    email: p.email,
    first_name: p.first_name,
    last_name: p.last_name,
    role: KIND[owner.kind].role,
    factory_id: owner.kind === "factory" ? owner.id : null,
    organization_id: owner.kind === "organization" ? owner.id : null,
    athlete_id: null,
    password: "",
    contact_id: contactId,
  });

// What to tell the admin once a sign-in is made: emailed, or the temporary password to pass on.
export function signInMessage(name: string, created: Created): { kind: "success" | "error"; text: string } {
  if (created.emailed) return { kind: "success", text: `${name} can sign in. They've been emailed a welcome with a temporary password.` };
  const password = created.password ? ` Their temporary password is ${created.password}` : "";
  return { kind: "error", text: `${name} can sign in, but the welcome email wasn't sent: ${created.not_sent}.${password}` };
}

// The window to add a person, with the sign-in tickbox.
function AddPerson({ owner, onClose }: { owner: PeopleOwner; onClose: () => void }) {
  const { notify } = useNotice();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const emailRequired = owner.kind === "organization" || FACTORY_EMAIL_REQUIRED;
  const [email, setEmail] = useState("");
  const [signIn, setSignIn] = useState(true);
  // Signing in takes an email.
  const canSignIn = emailRequired || email !== "";
  return (
    <Dialog title={`Add a person at ${owner.name}`} onClose={onClose}>
      <form
        className="stack"
        onInput={(event) => setEmail(typedEmail(event.currentTarget))}
        onSubmit={async (event) => {
          const v = formValues(event);
          const p = personFrom(v);
          const problem = personAddressProblem(v);
          if (problem) return notify("error", problem);
          setBusy(true);
          try {
            const contactId = await addPerson(owner, p);
            await savePersonAddress(contactId, p);
            const name = `${p.first_name} ${p.last_name}`;
            if (signIn && p.email) {
              try {
                const msg = signInMessage(name, await letSignIn(owner, contactId, p));
                notify(msg.kind, msg.text, { keep: msg.kind === "error" });
              } catch (error) {
                notify("error", `${name} is added, but couldn't be given a sign-in: ${messageOf(error)}. Try Let them sign in under People.`, { keep: true });
              }
            } else {
              notify("success", `${name} is added to ${owner.name}.`);
            }
            void Promise.all([invalidate(queryClient, KIND[owner.kind].links), invalidate(queryClient, "contacts"), invalidate(queryClient, "profiles")]);
            onClose();
          } catch (error) {
            notify("error", `Couldn't add the person: ${messageOf(error)}`);
          } finally {
            setBusy(false);
          }
        }}
      >
        <PersonFields autoFocus address emailRequired={emailRequired} />
        <label className="check-row">
          <input type="checkbox" checked={signIn && canSignIn} disabled={!canSignIn} onChange={(e) => setSignIn(e.target.checked)} />
          <span>
            <strong>Let them sign in to the Dashboard</strong>
            <span className="muted small block">{canSignIn ? `${KIND[owner.kind].signInFor} They get a welcome email.` : "They need an email to sign in."}</span>
          </span>
        </label>
        <p className="muted small">Someone already in the Dashboard with this email is linked, not added twice.</p>
        <div className="form-actions">
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "Adding…" : "Add person"}
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// Taking someone off a factory or organization: they stay in Contacts (deleting them for good is on their own page, which shows
// everything they're linked to). Their sign-in is switched off unless the admin unticks it (disabled, not deleted,
// so it can be turned back on from Users). If they got the factory's emails, the admin chooses who gets them now.
export function RemovePerson({
  owner,
  person,
  account,
  onClose,
}: {
  owner: PeopleOwner;
  person: LinkedContact;
  account?: User;
  onClose: () => void;
}) {
  const { notify } = useNotice();
  const queryClient = useQueryClient();
  const others = owner.contacts.filter((c) => c.id !== person.id);
  const { links } = KIND[owner.kind];
  const [switchOff, setSwitchOff] = useState(true);
  const [nextDefault, setNextDefault] = useState(others[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const name = fullName(person);
  // A club user whose account is set to another organization only reaches this one through their person: taking them
  // off it is enough, and their sign-in stays on for the other.
  const throughPerson = owner.kind === "organization" && account?.organization_id !== owner.id;
  const canSignIn = account && !account.disabled_at && !throughPerson;

  const remove = async () => {
    setBusy(true);
    try {
      unwrap(
        owner.kind === "factory"
          ? await supabase.from("factory_contacts").delete().eq("factory_id", owner.id).eq("contact_id", person.id).select("contact_id")
          : await supabase.from("organization_contacts").delete().eq("organization_id", owner.id).eq("contact_id", person.id).select("contact_id"),
      );
      // With one person left the database makes them the default itself; with more, the one chosen.
      if (person.is_default && others.length > 1 && nextDefault) {
        unwrap(
          owner.kind === "factory"
            ? await supabase.from("factory_contacts").update({ is_default: true }).eq("factory_id", owner.id).eq("contact_id", nextDefault).select("contact_id")
            : await supabase.from("organization_contacts").update({ is_default: true }).eq("organization_id", owner.id).eq("contact_id", nextDefault).select("contact_id"),
        );
      }
      let signIn = "";
      if (canSignIn && switchOff) {
        try {
          await manageUser({ user: account, action: "disable" });
          signIn = " Their sign-in is switched off.";
        } catch (error) {
          signIn = ` Their sign-in couldn't be switched off (${messageOf(error)}): do it on the Users page.`;
        }
      }
      notify(signIn.includes("couldn't") ? "error" : "success", `${name} is no longer one of ${owner.name}'s people.${signIn} They're still in Contacts.`, {
        keep: signIn.includes("couldn't"),
      });
      void Promise.all([invalidate(queryClient, links), invalidate(queryClient, "profiles")]);
      onClose();
    } catch (error) {
      notify("error", `Couldn't remove ${name}: ${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Remove ${name} from ${owner.name}?`} onClose={onClose}>
      <div className="stack">
        <ul className="confirm-list">
          <li>{name} won&apos;t be one of {owner.name}&apos;s people any more.</li>
          {person.is_default &&
            (others.length === 0 ? (
              <li>Nobody else gets {owner.name}&apos;s emails yet: add a person afterwards.</li>
            ) : others.length === 1 ? (
              <li>
                {fullName(others[0])} will get {owner.name}&apos;s emails instead.
              </li>
            ) : (
              <li>
                <label>
                  Who gets {owner.name}&apos;s emails now?
                  <select value={nextDefault} onChange={(e) => setNextDefault(e.target.value)}>
                    {others.map((c) => (
                      <option key={c.id} value={c.id}>
                        {fullName(c)}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          {account && !account.disabled_at && throughPerson && (
            <li>They keep their sign-in for their other organizations, but won&apos;t see {owner.name}&apos;s orders any more.</li>
          )}
          <li>
            They stay in <Link to={`/contacts/${person.id}`}>Contacts</Link>, where you can delete them for good.
          </li>
        </ul>
        {canSignIn && (
          <label className="check-row">
            <input type="checkbox" checked={switchOff} onChange={(e) => setSwitchOff(e.target.checked)} />
            <span>
              <strong>Switch off their sign-in</strong>
              <span className="muted small block">
                So they can&apos;t see {owner.name}&apos;s orders any more. It can be turned back on from the Users page.
              </span>
            </span>
          </label>
        )}
        <div className="form-actions">
          <button type="button" className="danger" disabled={busy} onClick={remove}>
            {busy ? "Removing…" : `Remove from ${owner.name}`}
          </button>
          <button type="button" data-autofocus onClick={onClose}>
            Keep them
          </button>
        </div>
      </div>
    </Dialog>
  );
}

// Says who gets an organization's or factory's emails, or why nobody does.
export function EmailRecipientNote({ contacts, who }: { contacts: LinkedContact[]; who: string }) {
  const def = contacts.find((c) => c.is_default);
  if (!def) {
    return (
      <p className="muted small">
        Nobody gets the emails, so {who} gets none.{contacts.length > 0 && <> Choose someone with <strong>Edit</strong>, then <strong>Give them the emails</strong>.</>}
      </p>
    );
  }
  if (!def.email) {
    return <p className="muted small">{fullName(def)} gets the emails but has no email address, so {who} gets none.</p>;
  }
  return (
    <p className="muted small">
      Emails for {who} go to {fullName(def)} ({def.email}).
    </p>
  );
}

// The People section on a factory's or an organization's page.
export function People({ owner, users }: { owner: PeopleOwner; users?: User[] }) {
  const { notify } = useNotice();
  const queryClient = useQueryClient();
  const contacts = useContacts();
  const { link, makeDefault } = useLinkActions();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [signingIn, setSigningIn] = useState<string | null>(null);
  const [removing, setRemoving] = useState<LinkedContact | null>(null);
  // Starts the picker afresh after each person added.
  const [pickerKey, setPickerKey] = useState(0);
  const who = owner.name;

  // Its sign-ins: those set to it, and, for an organization, club users whose person is one of its people (a club user
  // belongs to every organization their person is with).
  const ownUsers = (users ?? []).filter(
    (u) =>
      u.role === KIND[owner.kind].role &&
      (u[KIND[owner.kind].column] === owner.id || (owner.kind === "organization" && Boolean(u.contact_id) && owner.contacts.some((c) => c.id === u.contact_id))),
  );
  const accountOf = (contactId: string) => ownUsers.find((u) => u.contact_id === contactId);
  // Users still able to sign in who aren't any of its people (added before people and sign-ins were linked).
  const otherAccounts = ownUsers.filter((u) => !u.disabled_at && (!u.contact_id || !owner.contacts.some((c) => c.id === u.contact_id)));
  const linked = new Set(owner.contacts.map((c) => c.id));
  const available = (contacts.data ?? []).filter((c) => !linked.has(c.id));

  const signIn = async (c: LinkedContact) => {
    if (!c.email) return notify("error", `${fullName(c)} needs an email before they can sign in. Add it on their contact page.`);
    setSigningIn(c.id);
    try {
      const msg = signInMessage(fullName(c), await letSignIn(owner, c.id, { first_name: c.first_name, last_name: c.last_name, email: c.email }));
      notify(msg.kind, msg.text, { keep: msg.kind === "error" });
      await invalidate(queryClient, "profiles");
    } catch (error) {
      notify("error", `Couldn't give ${fullName(c)} a sign-in: ${messageOf(error)}`);
    } finally {
      setSigningIn(null);
    }
  };

  return (
    <>
      {adding && <AddPerson owner={owner} onClose={() => setAdding(false)} />}
      {removing && <RemovePerson owner={owner} person={removing} account={accountOf(removing.id)} onClose={() => setRemoving(null)} />}
      <div className="section-head">
        <h2>
          People <Count n={owner.contacts.length} />
        </h2>
        <div className="row-actions">
          <button type="button" className="small" onClick={() => setAdding(true)}>
            Add a person
          </button>
          <button type="button" className="small" onClick={() => setEditing((e) => !e)}>
            {editing ? "Done" : "Edit"}
          </button>
        </div>
      </div>
      {owner.contacts.length ? (
        <ul className="people-list">
          {owner.contacts.map((c) => {
            const l = { owner: owner.kind, owner_id: owner.id, contact_id: c.id };
            const account = accountOf(c.id);
            return (
              <li key={c.id}>
                <div>
                  <Link to={`/contacts/${c.id}`} className="strong">
                    {fullName(c)}
                  </Link>
                  <span className="muted small block">
                    <OrDash>{c.email}</OrDash>
                    {c.phone ? ` · ${c.phone}` : ""}
                  </span>
                </div>
                <div className="people-badges">
                  {c.is_default && (
                    <span className="badge" title={`Gets the emails for ${who}`}>
                      Gets the emails
                    </span>
                  )}
                  {account ? (
                    <span className={`status ${account.disabled_at ? "tone-muted" : "tone-success"}`}>{account.disabled_at ? "Sign-in disabled" : "Can sign in"}</span>
                  ) : (
                    users && (
                      <>
                        <span className="status tone-muted">Contact only</span>
                        <button type="button" className="link-button small" disabled={signingIn === c.id} onClick={() => signIn(c)}>
                          {signingIn === c.id ? "Making their sign-in…" : "Let them sign in"}
                        </button>
                      </>
                    )
                  )}
                  {editing && !c.is_default && (
                    <button type="button" className="ghost small" disabled={isBusyWith(makeDefault, l)} onClick={() => makeDefault.mutate(l)}>
                      Give them the emails
                    </button>
                  )}
                  {editing && (
                    <button type="button" className="ghost small" onClick={() => setRemoving(c)}>
                      Remove from {owner.name}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty">Nobody yet, so {who} gets no emails and nobody there can sign in.</p>
      )}
      {owner.contacts.length > 0 && <EmailRecipientNote contacts={owner.contacts} who={who} />}
      {otherAccounts.length > 0 && (
        <p className="muted small">
          Also signs in for {who}: {otherAccounts.map((u) => [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email).join(", ")}. See the{" "}
          <Link to="/users">Users</Link> page.
        </p>
      )}
      {editing && available.length > 0 && (
        <form
          className="link-form"
          onSubmit={(event) => {
            const { contact } = formValues(event);
            if (contact) link.mutate({ owner: owner.kind, owner_id: owner.id, contact_id: contact }, { onSuccess: () => setPickerKey((k) => k + 1) });
          }}
        >
          {/* Type a name or email to find them; the list scrolls. */}
          <SearchSelect
            key={pickerKey}
            name="contact"
            label={<span className="sr-only">Someone already in the Dashboard</span>}
            emptyLabel="Or add someone already in the Dashboard…"
            options={available.map((c) => ({ value: c.id, label: fullName(c), hint: c.email ?? undefined }))}
          />
          <button type="submit" className="primary" disabled={link.isPending}>
            Add
          </button>
        </form>
      )}
    </>
  );
}
