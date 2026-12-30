import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader, useRemoteList } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { Optional, BackLink, Count, EmailInput, FormButtons, Missing, OrDash, QueryGate, loadingState, Needed } from "../../components/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidate, saveAthlete, useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { ADDRESS_FIELDS } from "../../lib/constants";
import { messageOf } from "../../lib/supabase";
import { NO_PLACE, countNotes, useAthletes, useCalls, useContact, useContactList, useContactPlaces, useFactories, useNotesAbout, useOrganizations, useUsers, type Contact, type ContactFilter, type User } from "../../data/queries";
import { AthleteSignIn } from "../athletes/AthleteSignIn";
import { STATUS_LABELS } from "../athletes/athleteFields";
import { FACTORY_EMAIL_REQUIRED, RemovePerson, letSignIn, signInMessage, type PeopleOwner } from "./People";
import { manageUser } from "../../data/createUser";
import { addressLines, contactLocation, formatDate, fullName, addressMissing, addressMessage, place, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { NotesSection } from "../notes/NotesSection";
import { ContactCalls } from "../calls/CallsPage";
import { ContactDetailsFields, DeliveryAddress, Phone } from "./ContactDetails";
import { contactDetailsRow } from "./details";
import { isBusyWith, useLinkActions, type LinkOwner } from "../organizations/links";
import { useUiState } from "../../lib/uiState";
import { useConfirm } from "../../components/Confirm";
import { SearchSelect } from "../../components/SearchSelect";

function ContactForm({ contact }: { contact?: Contact }) {
  const save = useSaveRecord("contacts");
  const { notify } = useNotice();
  const back = contact ? `/contacts/${contact.id}` : "/contacts";
  const emailRequired = FACTORY_EMAIL_REQUIRED || !contact?.factories.length || contact.organizations.length > 0;
  const text = (name: "first_name" | "last_name" | "email") => contact?.[name] ?? "";
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = {
            first_name: v.first_name,
            last_name: v.last_name,
            email: orNull(v.email.toLowerCase()),
            ...contactDetailsRow(v),
          };
          if (!row.first_name || !row.last_name) return notify("error", "The contact needs a first and last name.");
          if (!row.email && emailRequired) return notify("error", "The contact needs an email: it's where the app sends their emails.");
          const missing = addressMissing(v, { recipient: null, phone: "phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          save.mutate({ row, id: contact?.id, label: fullName(row) });
        }}
      >
        <label>
          <Needed>First name</Needed>
          <input name="first_name" required autoFocus autoComplete="off" defaultValue={text("first_name")} />
        </label>
        <label>
          <Needed>Last name</Needed>
          <input name="last_name" required autoComplete="off" defaultValue={text("last_name")} />
        </label>
        <label>
          {emailRequired ? <Needed>Email</Needed> : <Optional>Email</Optional>}
          <EmailInput name="email" required={emailRequired} autoComplete="off" defaultValue={text("email")} placeholder="Where the app sends this contact's emails" />
        </label>
        <ContactDetailsFields contact={contact} />
        <FormButtons label={contact ? "Save changes" : "Add contact"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

const linkedNames = (c: Contact) => [...(c.athlete ? ["Athlete"] : []), ...[...c.organizations, ...c.factories].map((o) => o.name)].join(", ");

// Adding a contact happens in a window over the list (#/contacts/new); it opens the new one's page.
function AddContact() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add contact" onClose={() => navigate("/contacts")}>
      <ContactForm />
    </Dialog>
  );
}

export function ContactsPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  // A selected contact gets its own page, which loads only that contact; adding one (#/contacts/new) opens a window
  // over the list.
  if (id && id !== "new") return <ContactRecord id={id} editing={editing} />;
  return <ContactList adding={id === "new"} />;
}

function ContactRecord({ id, editing }: { id: string; editing: boolean }) {
  const contact = useContact(id);
  return (
    <QueryGate queries={[contact]}>
      {() => (contact.data ? <ContactPage contact={contact.data} editing={editing} /> : <Missing back="/contacts" backLabel="Contacts" what="contact" />)}
    </QueryGate>
  );
}

// The Contacts list. It starts empty, asking for a country, state, link or search, so it stays quick with thousands
// of contacts; then the database filters, searches and sorts it (by country, then first name, unless a column is
// chosen) and sends 100 at a time.
function ContactList({ adding }: { adding: boolean }) {
  const ask = useConfirm();
  const removeMany = useDeleteRecords("contacts", "contacts");
  const users = useUsers();
  const { notify } = useNotice();
  const remote = useRemoteList("Contacts");
  const [filter, setFilter] = useUiState<ContactFilter>("contactsFilter", { country: "", state: "", linked: "" });
  const [showAll, setShowAll] = useUiState<boolean>("contactsShowAll", false);
  const chosen = showAll || Boolean(filter.country || filter.state || filter.linked || remote.search);
  const contacts = useContactList(filter, remote.search, remote.sort, chosen);
  const places = useContactPlaces();
  const change = (next: Partial<ContactFilter>) => setFilter({ ...filter, ...next });

  // A contact changed between two pages could come twice.
  const all = chosen ? [...new Map((contacts.data?.pages ?? []).flatMap((p) => p.contacts).map((c) => [c.id, c])).values()] : [];
  const matching = contacts.data?.pages[0]?.total ?? 0;
  // A to Z, with contacts without a country last.
  const countries = [...new Set((places.data ?? []).map((p) => p.country ?? NO_PLACE))].sort(
    (a, b) => Number(a === NO_PLACE) - Number(b === NO_PLACE) || a.localeCompare(b),
  );
  const states = [...new Set((places.data ?? []).filter((p) => !filter.country || (p.country ?? NO_PLACE) === filter.country).map((p) => p.state ?? NO_PLACE))].sort(
    (a, b) => Number(a === NO_PLACE) - Number(b === NO_PLACE) || a.localeCompare(b),
  );
  const countIn = (country: string) => (places.data ?? []).filter((p) => (p.country ?? NO_PLACE) === country).reduce((n, p) => n + Number(p.contacts), 0);
  const countInState = (state: string) =>
    (places.data ?? [])
      .filter((p) => (!filter.country || (p.country ?? NO_PLACE) === filter.country) && (p.state ?? NO_PLACE) === state)
      .reduce((n, p) => n + Number(p.contacts), 0);
  const reset = () => {
    setFilter({ country: "", state: "", linked: "" });
    remote.list.search.setQuery("");
    setShowAll(false);
  };

  return (
    <>
      {adding && <AddContact />}
      <ListPage
        title="Contacts"
        count={chosen ? matching : places.data?.reduce((n, p) => n + Number(p.contacts), 0)}
        newTo="/contacts/new"
        newLabel="Add"
        placeholder="Search contacts"
        empty="No contacts match."
        loading={
          chosen ? (
            loadingState([contacts])
          ) : (
            <div className="empty contacts-start">
              <p>Choose a country, state or link, or search, to see contacts.</p>
              <button type="button" className="link-button" onClick={() => setShowAll(true)}>
                Show all contacts
              </button>
            </div>
          )
        }
        filters={
          <>
            <select className="filter" aria-label="Filter by country" value={filter.country} onChange={(e) => change({ country: e.target.value, state: "" })}>
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c === NO_PLACE ? "No country" : c} ({countIn(c)})
                </option>
              ))}
            </select>
            <select className="filter" aria-label="Filter by state" value={filter.state} onChange={(e) => change({ state: e.target.value })}>
              <option value="">All states</option>
              {states.map((st) => (
                <option key={st} value={st}>
                  {st === NO_PLACE ? "No state" : st} ({countInState(st)})
                </option>
              ))}
            </select>
            <select className="filter" aria-label="Filter by what they're linked to" value={filter.linked} onChange={(e) => change({ linked: e.target.value })}>
              <option value="">All links</option>
              <option value="none">Not linked</option>
              <option value="factory">Factories</option>
              <option value="athlete">Athletes</option>
              <option value="organization">Organizations</option>
            </select>
            {chosen && (
              <button type="button" className="link-button small" onClick={reset}>
                Clear
              </button>
            )}
          </>
        }
        remote={{
          ...remote.list,
          more: contacts.hasNextPage && (
            <div className="list-more">
              <span className="muted small">
                Showing {all.length} of {matching}
              </span>
              <button type="button" onClick={() => contacts.fetchNextPage()} disabled={contacts.isFetchingNextPage}>
                {contacts.isFetchingNextPage ? "Loading…" : "Show more"}
              </button>
            </div>
          ),
        }}
        deletion={{
          nouns: "contacts",
          busy: removeMany.isPending,
          onDelete: async (ids, done) => {
            const picked = all.filter((c) => ids.includes(c.id));
            const links = picked.reduce((n, c) => n + c.organizations.length + c.factories.length, 0);
            const defaults = picked.flatMap((c) => [...c.organizations, ...c.factories].filter((o) => o.is_default).map((o) => o.name));
            const noteCount = await countNotes("contact_id", ids);
            // Their sign-ins that are still on: deleting them switches those off.
            const accounts = (users.data ?? []).filter((u) => u.contact_id && ids.includes(u.contact_id) && !u.disabled_at);
            const message = deleteManyMessage(picked.map(fullName), "contacts", [
              links > 0 && "They'll no longer be people of the organizations and factories they're with. Those themselves are kept.",
              defaults.length > 0 && `They get the emails for ${defaults.join(", ")}, so choose who gets them now on those pages.`,
              accounts.length > 0 && `${plural(accounts.length, "sign-in")} will be switched off. ${accounts.length === 1 ? "It" : "They"} can be turned back on from the Users page.`,
              noteCount > 0 && `${plural(noteCount, "note")} will be deleted too.`,
            ]);
            if (!(await ask(message))) return done();
            const failed: string[] = [];
            for (const account of accounts) await manageUser({ user: account, action: "disable" }).catch(() => failed.push(account.email ?? ""));
            // Only contacts whose sign-in is off are deleted, so nobody keeps signing in without being anyone's person.
            const kept = new Set(accounts.filter((a) => failed.includes(a.email ?? "")).map((a) => a.contact_id));
            if (kept.size) notify("error", `${plural(kept.size, "contact")} wasn't deleted: their sign-in couldn't be switched off. Do it on the Users page first.`, { keep: true });
            const go = picked.filter((c) => !kept.has(c.id));
            if (go.length) removeMany.mutate(go.map((c) => ({ id: c.id, label: fullName(c) })), { onSettled: done });
            else done();
          },
        }}
        head={
          <>
            <SortHeader column="first_name">First name</SortHeader>
            <SortHeader column="last_name">Last name</SortHeader>
            <SortHeader column="email" className="hide-sm">
              Email
            </SortHeader>
            <SortHeader column="location" className="hide-sm">
              Location
            </SortHeader>
            <SortHeader column="linked">Linked to</SortHeader>
          </>
        }
        rows={all.map((c) => ({
          key: c.id,
          to: `/contacts/${c.id}`,
          label: fullName(c),
          cells: (
            <>
              <td>
                <Link to={`/contacts/${c.id}`} className="strong">
                  {c.first_name}
                </Link>
              </td>
              <td>{c.last_name}</td>
              <td className="hide-sm">
                <OrDash>{c.email}</OrDash>
              </td>
              <td className="hide-sm">
                <OrDash>{listLocation(c)}</OrDash>
              </td>
              <td>
                <OrDash>{linkedNames(c)}</OrDash>
              </td>
            </>
          ),
        }))}
      />
    </>
  );
}

// Where a contact is, for the list: city, state, country.
const listLocation = (c: Contact) => [c.city, c.state, c.country].map((v) => v?.trim()).filter(Boolean).join(", ");

// Full page for one contact, laid out like the organization page.
function ContactPage({ contact, editing }: { contact: Contact; editing: boolean }) {
  const ask = useConfirm();
  const remove = useDeleteRecord("contacts");
  const notes = useNotesAbout("contact_id", contact.id);
  const label = fullName(contact);
  const navigate = useNavigate();
  // The organizations and factories open for linking, unlinking and choosing the default from their own section's Edit.
  const [linksEditing, setLinksEditing] = useState<LinkOwner | null>(null);
  const toggleLinks = (owner: LinkOwner) => setLinksEditing((open) => (open === owner ? null : owner));
  const users = useUsers();
  const calls = useCalls();
  const callCount = (calls.data ?? []).filter((c) => c.contact_ids.includes(contact.id)).length;
  // A contact who's with something shows only what they're with; one who isn't yet shows every section, to link them.
  const linkedToAnything = Boolean(contact.athlete) || contact.organizations.length > 0 || contact.factories.length > 0;
  const { notify } = useNotice();
  // Their sign-in, if they have one that's still on: deleting them switches it off.
  const account = users.data?.find((u) => u.contact_id === contact.id && !u.disabled_at);

  const confirmDelete = async () => {
    const links = contact.organizations.length + contact.factories.length;
    const defaults = [...contact.organizations, ...contact.factories].filter((o) => o.is_default).map((o) => o.name);
    const noteCount = notes.data?.length ?? 0;
    const message = deleteMessage(label, [
      links > 0 && "They'll no longer be one of the people of the organizations and factories they're with. Those themselves are kept.",
      defaults.length > 0 && `They get the emails for ${defaults.join(", ")}, so choose who gets them now on ${defaults.length === 1 ? "its" : "their"} page.`,
      Boolean(account) && "Their sign-in will be switched off. It can be turned back on from the Users page.",
      noteCount > 0 && `Their ${plural(noteCount, "note")} will be deleted too.`,
    ]);
    if (!(await ask(message))) return;
    if (account) {
      try {
        await manageUser({ user: account, action: "disable" });
      } catch (error) {
        return notify("error", `${label} wasn't deleted: their sign-in couldn't be switched off (${messageOf(error)}). Switch it off on the Users page first.`);
      }
    }
    remove.mutate({ id: contact.id, label });
  };

  return (
    <>
      <BackLink to="/contacts">Contacts</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{label}</h1>
          <ContactSummary contact={contact} users={users.data} />
        </div>
        <div className="section-actions">
          {/* The quickest ways to reach them, where they have an email or phone. */}
          {contact.email && (
            <a href={`mailto:${contact.email}`} className="button">
              Email
            </a>
          )}
          {contact.phone && (
            <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="button">
              Call
            </a>
          )}
          {contact.email && <CopyEmail email={contact.email} />}
          {/* An athlete's contact goes when the athlete is deleted, not on its own. */}
          {!contact.athlete && (
            <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending}>
              Delete
            </button>
          )}
        </div>
      </div>
      {/* Three full-width blocks: the contact's details, its organizations, then its factories. */}
      <div className="detail-grid stacked titles-outside">
        <section className="card section half">
          <>
            {/* Edit sits on the section it changes and opens a window over the page, like on an organization. */}
            <div className="section-head">
              <h2>Contact details</h2>
              <Link to={`/contacts/${contact.id}/edit`} className="button small">
                Edit
              </Link>
            </div>
              {/* The name is the page's title; every other field is shown, empty ones saying what's missing. */}
              <dl className="details across">
                <div>
                  <dt>Email</dt>
                  <dd>{contact.email ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : <span className="muted">No email yet</span>}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{contact.phone ? <Phone contact={contact} /> : <span className="muted">No phone yet</span>}</dd>
                </div>
                <div>
                  <dt>Address</dt>
                  <dd>{addressLines(contact).length ? <DeliveryAddress contact={contact} /> : <span className="muted">No address yet</span>}</dd>
                </div>
                <div>
                  <dt>Added</dt>
                  <dd>{formatDate(contact.created_at)}</dd>
                </div>
              </dl>
          </>
        </section>
        {/* Only what they're with: a factory's person has no empty Athlete or Organizations section, and so on. */}
        {(!linkedToAnything || contact.athlete) && (
          <section className="card section half">
            <ContactAthlete contact={contact} />
          </section>
        )}
        {(!linkedToAnything || contact.organizations.length > 0) && (
          <section className="card section half">
            <ContactOwners contact={contact} owner="organization" editing={linksEditing === "organization"} onToggle={() => toggleLinks("organization")} />
          </section>
        )}
        {(!linkedToAnything || contact.factories.length > 0) && (
          <section className="card section half">
            <ContactOwners contact={contact} owner="factory" editing={linksEditing === "factory"} onToggle={() => toggleLinks("factory")} />
          </section>
        )}
        {/* With no calls, just a line, not an empty box. */}
        <section className={`card section${calls.data && callCount === 0 ? " quiet" : ""}`}>
          <ContactCalls contactId={contact.id} />
        </section>
        <section className="card section">
          <NotesSection subject={{ contact_id: contact.id }} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit contact" onClose={() => navigate(`/contacts/${contact.id}`)}>
          <ContactForm contact={contact} />
        </Dialog>
      )}
    </>
  );
}

// Whether this contact is an athlete, with a link to their page. A contact who isn't can be made one: their name,
// email, phone and address become the athlete's, and the rest is filled in on the athlete's page.
function ContactAthlete({ contact }: { contact: Contact }) {
  const athletes = useAthletes();
  const athlete = contact.athlete ? athletes.data?.find((a) => a.id === contact.athlete?.id) : undefined;
  // e.g. "OC1, OC6 · Hulakai"
  const athleteLine = athlete ? [athlete.disciplines.join(", "), athlete.clubs.join(", ")].filter(Boolean).join(" · ") : "";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useNotice();
  const make = useMutation({
    mutationFn: () =>
      saveAthlete(
        {
          person: {
            first_name: contact.first_name,
            last_name: contact.last_name,
            email: contact.email,
            phone: contact.phone,
            whatsapp: contact.whatsapp,
            ...Object.fromEntries(ADDRESS_FIELDS.map((f) => [f, contact[f]])),
          },
          profile: {},
        },
        undefined,
        contact.id,
      ),
    onSuccess: async (athleteId) => {
      await invalidate(queryClient, "athletes");
      notify("success", `${fullName(contact)} is now an athlete. Add their sizes and disciplines here.`, { keep: true });
      navigate(`/athletes/${athleteId}/edit`);
    },
    onError: (error) => notify("error", `Couldn't make ${fullName(contact)} an athlete: ${messageOf(error)}`),
  });
  return (
    <>
      <h2>Athlete</h2>
      {contact.athlete ? (
        // Laid out like their organizations and factories: who they are as an athlete, then their status and sign-in.
        <ul className="people-list">
          <li>
            <div>
              <Link to={`/athletes/${contact.athlete.id}`} className="strong">
                {fullName(contact)} →
              </Link>
              {athleteLine && <span className="muted small block">{athleteLine}</span>}
            </div>
            <div className="people-badges">
              {athlete && <span className={`status ${athlete.status === "active" ? "tone-success" : "tone-muted"}`}>{STATUS_LABELS[athlete.status] ?? athlete.status}</span>}
              <AthleteSignIn athlete={{ id: contact.athlete.id, contact_id: contact.id, first_name: contact.first_name, last_name: contact.last_name, email: contact.email }} />
            </div>
          </li>
        </ul>
      ) : (
        <div className="inline-add">
          <p className="muted">Not an athlete.</p>
          <button type="button" onClick={() => make.mutate()} disabled={make.isPending}>
            Make athlete
          </button>
        </div>
      )}
    </>
  );
}

// The organizations or factories this contact is with, whether they get its emails and whether they can sign in for it.
// Linking, unlinking and choosing the default show once the section's Edit is clicked (Done closes them).
function ContactOwners({ contact, owner, editing, onToggle }: { contact: Contact; owner: LinkOwner; editing: boolean; onToggle: () => void }) {
  const organizations = useOrganizations();
  const factories = useFactories();
  const users = useUsers();
  const { notify } = useNotice();
  const queryClient = useQueryClient();
  const { link, makeDefault } = useLinkActions();
  // Taking them off one, in the same window as on that organization's or factory's People.
  const [removing, setRemoving] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState<string | null>(null);
  // This person's sign-in, if they have one: a contact is at most one account.
  const account = users.data?.find((u) => u.contact_id === contact.id);
  const kind = owner === "factory" ? ("factory" as const) : ("organization" as const);
  const accountFor = (id: string) =>
    account && (owner === "factory" ? account.role === "factory" && account.factory_id === id : account.role === "club") ? account : undefined;
  // The organization or factory with all its people, for the Remove window.
  const fullOwner = (id: string): PeopleOwner | null => {
    const found = (owner === "factory" ? factories.data : organizations.data)?.find((o) => o.id === id);
    return found ? { kind, id: found.id, name: found.name, contacts: found.contacts } : null;
  };
  const signIn = async (id: string, name: string) => {
    if (!contact.email) return notify("error", `${fullName(contact)} needs an email before they can sign in. Add it with Edit.`);
    setSigningIn(id);
    try {
      const msg = signInMessage(fullName(contact), await letSignIn({ kind, id }, contact.id, { first_name: contact.first_name, last_name: contact.last_name, email: contact.email }));
      notify(msg.kind, `${msg.text} They sign in for ${name}.`, { keep: msg.kind === "error" });
      await invalidate(queryClient, "profiles");
    } catch (error) {
      notify("error", `Couldn't give ${fullName(contact)} a sign-in: ${messageOf(error)}`);
    } finally {
      setSigningIn(null);
    }
  };
  const removingOwner = removing ? fullOwner(removing) : null;
  const removingPerson = removingOwner?.contacts.find((c) => c.id === contact.id);
  const isFactory = owner === "factory";
  const linkedTo: { id: string; name: string; is_default: boolean; where: string }[] = isFactory
    ? contact.factories.map((f) => ({ ...f, where: f.country ?? "" }))
    : contact.organizations.map((o) => ({ ...o, where: place(o) }));
  const linked = new Set(linkedTo.map((o) => o.id));
  const all = (isFactory ? factories.data : organizations.data) ?? [];
  const available = all.filter((o) => !linked.has(o.id));
  const route = isFactory ? "factories" : "organizations";
  const noun = isFactory ? "factory" : "organization";

  return (
    <>
      {removingOwner && removingPerson && (
        <RemovePerson owner={removingOwner} person={removingPerson} account={accountFor(removingOwner.id)} onClose={() => setRemoving(null)} />
      )}
      <div className="section-head">
        <h2>
          {isFactory ? "Factories" : "Organizations"} <Count n={linkedTo.length} />
        </h2>
        <button type="button" className="small" onClick={onToggle}>
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      {linkedTo.length ? (
        // Laid out like People on an organization's or factory's page: the name, then what they do there.
        <ul className="people-list">
          {linkedTo.map((o) => {
            const l = { owner, owner_id: o.id, contact_id: contact.id };
            const theirs = accountFor(o.id);
            return (
              <li key={o.id}>
                <div>
                  <Link to={`/${route}/${o.id}`} className="strong">
                    {o.name}
                  </Link>
                  {o.where && <span className="muted small block">{o.where}</span>}
                </div>
                <div className="people-badges">
                  {o.is_default && (
                    <span className="badge" title={`Gets the emails for ${o.name}`}>
                      Gets the emails
                    </span>
                  )}
                  {/* Whether they can sign in for this one, as on its People. */}
                  {theirs ? (
                    <span className={`status ${theirs.disabled_at ? "tone-muted" : "tone-success"}`}>{theirs.disabled_at ? "Sign-in disabled" : "Can sign in"}</span>
                  ) : (
                    users.data &&
                    !account && (
                      <>
                        <span className="status tone-muted">Contact only</span>
                        <button type="button" className="link-button small" disabled={signingIn === o.id} onClick={() => signIn(o.id, o.name)}>
                          {signingIn === o.id ? "Making their sign-in…" : "Let them sign in"}
                        </button>
                      </>
                    )
                  )}
                  {editing && !o.is_default && (
                    <button type="button" className="ghost small" disabled={isBusyWith(makeDefault, l)} onClick={() => makeDefault.mutate(l)}>
                      Give them the emails
                    </button>
                  )}
                  {editing && (
                    <button type="button" className="ghost small" onClick={() => setRemoving(o.id)}>
                      Remove from {o.name}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty">Not linked to any {noun} yet.</p>
      )}
      {editing && available.length > 0 && (
        <form
          className="link-form"
          onSubmit={(event) => {
            const { target } = formValues(event);
            if (target) link.mutate({ owner, owner_id: target, contact_id: contact.id });
          }}
        >
          {/* Type to find it; the list scrolls. */}
          <SearchSelect
            key={available.length}
            name="target"
            label={<span className="sr-only">{isFactory ? "Factory" : "Organization"} to link</span>}
            emptyLabel={`Choose ${isFactory ? "a factory" : "an organization"} to link…`}
            options={available.map((o) => ({ value: o.id, label: o.name, hint: o.country ?? undefined }))}
          />
          <button type="submit" className="primary" disabled={link.isPending}>
            Add
          </button>
        </form>
      )}
      {/* The same line in both blocks; it explains why there's nothing to choose when that's the case. */}
      {editing && (
        <p className="muted small">
          {available.length === 0 && (all.length ? `Already linked to every ${noun}. ` : `No ${route} yet. `)}
          <Link to={`/${route}/new`}>Add {isFactory ? "a factory" : "an organization"}</Link>
        </p>
      )}
    </>
  );
}

// The line under a contact's name: what they're with in words, then the same coloured labels as on People for whether
// they get the emails and can sign in. e.g. "AIBORT [Gets the emails] [Can sign in]".
function ContactSummary({ contact, users }: { contact: Contact; users: User[] | undefined }) {
  const withNames = [...contact.organizations, ...contact.factories].map((o) => o.name);
  const linked = Boolean(contact.athlete) || withNames.length > 0;
  const account = users?.find((u) => u.contact_id === contact.id);
  const words = [
    contact.athlete && "Athlete",
    withNames.length > 2 ? `${withNames.slice(0, 2).join(", ")} and ${withNames.length - 2} more` : withNames.join(", "),
    contactLocation(contact),
  ].filter(Boolean);
  const getsEmails = [...contact.organizations, ...contact.factories].some((o) => o.is_default);
  return (
    <div className="contact-summary">
      <span className="muted">{words.length ? words.join(" · ") : "Not with an organization or factory yet"}</span>
      <span className="people-badges">
        {getsEmails && <span className="badge">Gets the emails</span>}
        {users &&
          (account ? (
            <span className={`status ${account.disabled_at ? "tone-muted" : "tone-success"}`}>{account.disabled_at ? "Sign-in disabled" : "Can sign in"}</span>
          ) : (
            linked && <span className="status tone-muted">Can't sign in</span>
          ))}
      </span>
    </div>
  );
}

// Copies their email, for pasting into another app.
function CopyEmail({ email }: { email: string }) {
  const { notify } = useNotice();
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(email).then(
          () => notify("success", `Copied ${email}.`),
          () => notify("error", "Couldn't copy the email. Select it under Contact details instead."),
        )
      }
    >
      Copy email
    </button>
  );
}
