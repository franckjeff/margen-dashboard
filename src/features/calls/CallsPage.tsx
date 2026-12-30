import { Suspense, lazy, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader, type ListGroup } from "../../components/ListPage";
import { RichText } from "../../components/RichText";
import { useNotice } from "../../components/Notice";
import { daysAway, formatLongDay } from "../../components/StepLine";
import { BackLink, Count, EmailInput, FormButtons, Missing, OrDash, Optional, QueryGate, loadingState, Needed } from "../../components/ui";
import { saveRow, useDbAction, useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { storeHeldPictures } from "../../lib/pictures";
import { useCallLinkOwners, useCalls, useContactDirectory, useProjects, type Call, type DirectoryContact } from "../../data/queries";
import { isOpenProject, managesProject } from "../projects/projects";
import { formatDateTime, fullName, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { supabase, unwrap } from "../../lib/supabase";
import { CALL_STATUSES, fromLocalInput, toLocalInput } from "./calls";

// The transcript's formatting toolbar, loaded when the form opens.
const RichTextEditor = lazy(() => import("../../components/RichTextEditor"));

// Calls MARGEN schedules or has had with people: who was on them (contacts, athletes included), a summary and the
// transcript (formatted text). Admins and Marketing users only; nothing is sent to the people on a call.

const WHEN_GROUPS: ListGroup[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Past" },
];

function StatusBadge({ status }: { status: string }) {
  // Done in the fluo green, cancelled in red, scheduled in the usual badge color (the same classes as Active and Disabled).
  const look = status === "done" ? " active-badge" : status === "cancelled" ? " disabled-badge" : "";
  return <span className={`badge${look}`}>{CALL_STATUSES[status] ?? status}</span>;
}


function CallForm({ call }: { call?: Call }) {
  const save = useSaveRecord("calls");
  const { notify } = useNotice();
  const { role, userId } = useSignedIn();
  const projects = useProjects();
  const back = call ? `/calls/${call.id}` : "/calls";
  // The active projects this user manages (every one for admins), and the call's project now, whatever it is.
  const current = call?.project_id ? projects.data?.find((p) => p.id === call.project_id) : undefined;
  const projectChoices = [
    ...(call?.project_id && !(current && isOpenProject(current) && managesProject(current, role, userId))
      ? [{ id: call.project_id, name: current?.name ?? "A project you don't manage" }]
      : []),
    ...(projects.data ?? []).filter((p) => isOpenProject(p) && managesProject(p, role, userId)),
  ];
  return (
    <>
      <form
        className="stack"
        onSubmit={(e) => {
          const v = formValues(e);
          const row = {
            title: v.title.trim(),
            topic: orNull(v.topic),
            scheduled_at: v.scheduled_at ? fromLocalInput(v.scheduled_at) : "",
            status: v.status || "scheduled",
            summary: orNull(v.summary),
            transcript: orNull(v.transcript),
            project_id: orNull(v.project_id),
          };
          if (!row.title || !row.scheduled_at) return notify("error", "The call needs a title and a date and time.");
          save.mutate({
            row,
            id: call?.id,
            label: row.title,
            // Pictures added before the call existed are stored now that it does.
            after: async (savedId) => {
              const stored = await storeHeldPictures(row.transcript, { call_id: savedId });
              if (!stored) return;
              await saveRow("calls", { transcript: stored.html }, savedId);
              if (stored.failed) return `${stored.failed === 1 ? "A picture" : `${stored.failed} pictures`} couldn't be stored. Add it again with Edit.`;
            },
          });
        }}
      >
        <label>
          <Needed>Title</Needed>
          <input name="title" required autoFocus autoComplete="off" maxLength={200} defaultValue={call?.title} placeholder="e.g. Call with JR" />
        </label>
        <div className="field-row">
          <label>
            <Needed>Date and time</Needed>
            <input type="datetime-local" name="scheduled_at" required defaultValue={call ? toLocalInput(call.scheduled_at) : ""} />
          </label>
          <label>
            Status
            <select name="status" defaultValue={call?.status ?? "scheduled"}>
              {Object.entries(CALL_STATUSES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <Optional>Topic</Optional>
          <input name="topic" autoComplete="off" maxLength={200} defaultValue={call?.topic ?? ""} placeholder="e.g. Content strategy for next season" />
        </label>
        <label>
          <Optional>Project</Optional>
          <select key={projects.isPending ? "loading" : "ready"} name="project_id" defaultValue={call?.project_id ?? ""} disabled={projects.isPending}>
            <option value="">Not in a project</option>
            {projectChoices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <Optional>Summary</Optional>
          <textarea name="summary" rows={4} maxLength={10000} defaultValue={call?.summary ?? ""} placeholder="What was agreed, next steps" />
        </label>
        <Suspense fallback={<p className="muted small">Loading the transcript…</p>}>
          <RichTextEditor
            name="transcript"
            label={<Optional>Transcript</Optional>}
            initial={call?.transcript}
            placeholder="Paste the meeting transcript here"
            pictures={call ? { call_id: call.id } : undefined}
          />
        </Suspense>
        {!call && <p className="muted small">Add the people on the call on its page, once it&apos;s saved.</p>}
        <FormButtons label={call ? "Save changes" : "Add call"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

function AddCall() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add call" onClose={() => navigate("/calls")}>
      <CallForm />
    </Dialog>
  );
}

// Names of the people on a call, from the contact directory.
const peopleOf = (call: Call, byId: Map<string, DirectoryContact>) =>
  call.contact_ids
    .map((id) => byId.get(id))
    .filter((c): c is DirectoryContact => !!c)
    .map(fullName)
    .sort()
    .join(", ");

export function CallsPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  const calls = useCalls();
  const directory = useContactDirectory();
  const removeMany = useDeleteRecords("calls", "calls");

  if (id && id !== "new") {
    return (
      <QueryGate queries={[calls]}>
        {() => {
          const call = calls.data!.find((c) => c.id === id);
          return call ? <CallPage call={call} editing={editing} /> : <Missing back="/calls" backLabel="Calls" what="call" />;
        }}
      </QueryGate>
    );
  }

  const now = new Date().toISOString();
  const byId = new Map((directory.data ?? []).map((c) => [c.id, c]));
  // Upcoming calls soonest first, then past ones newest first.
  const upcoming = (calls.data ?? []).filter((c) => c.scheduled_at >= now).reverse();
  const past = (calls.data ?? []).filter((c) => c.scheduled_at < now);
  const all = [...upcoming, ...past];
  return (
    <>
      {id === "new" && <AddCall />}
      <ListPage
        title="Calls"
        count={all.length}
        intro={
          calls.data &&
          (upcoming[0] ? (
            <>
              Next: <Link to={`/calls/${upcoming[0].id}`}>{upcoming[0].title}</Link>, {formatDateTime(upcoming[0].scheduled_at)}.
            </>
          ) : (
            "No calls coming up."
          ))
        }
        newTo="/calls/new"
        newLabel="Add"
        placeholder="Search calls"
        loading={loadingState([calls])}
        groups={WHEN_GROUPS}
        deletion={{
          nouns: "calls",
          busy: removeMany.isPending,
          onDelete: async (ids, done) => {
            const picked = all.filter((c) => ids.includes(c.id));
            if (await ask(deleteManyMessage(picked.map((c) => c.title), "calls", ["Their summaries and transcripts are deleted too. The people stay in contacts."])))
              removeMany.mutate(picked.map((c) => ({ id: c.id, label: c.title })), { onSettled: done });
          },
        }}
        head={
          <>
            <SortHeader column="title">Title</SortHeader>
            <SortHeader column="topic">Topic</SortHeader>
            <SortHeader column="people" className="hide-sm">
              People
            </SortHeader>
            <SortHeader column="when">When</SortHeader>
            <SortHeader column="status">Status</SortHeader>
            <SortHeader column="creator" className="hide-sm">
              Created by
            </SortHeader>
          </>
        }
        rows={all.map((c) => {
          const people = peopleOf(c, byId);
          return {
            key: c.id,
            to: `/calls/${c.id}`,
            label: c.title,
            group: c.scheduled_at >= now ? "upcoming" : "past",
            search: `${c.title} ${c.topic ?? ""} ${people} ${c.summary ?? ""}`.toLowerCase(),
            sort: { when: c.scheduled_at, title: c.title, topic: c.topic ?? "", people, status: CALL_STATUSES[c.status] ?? c.status, creator: c.created_by_name ?? "" },
            cells: (
              <>
                <td className="wrap">
                  <Link to={`/calls/${c.id}`} className="strong">
                    {c.title}
                  </Link>
                </td>
                <td className="wrap">
                  <OrDash>{c.topic}</OrDash>
                </td>
                <td className="wrap hide-sm">
                  <OrDash>{people}</OrDash>
                </td>
                <td className="nowrap">{formatDateTime(c.scheduled_at)}</td>
                <td>
                  <StatusBadge status={c.status} />
                </td>
                <td className="hide-sm">
                  <OrDash>{c.created_by_name}</OrDash>
                </td>
              </>
            ),
          };
        })}
      />
    </>
  );
}

function CallPage({ call, editing }: { call: Call; editing: boolean }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const remove = useDeleteRecord("calls");
  const projects = useProjects();
  const project = call.project_id ? projects.data?.find((p) => p.id === call.project_id) : undefined;
  const at = new Date(call.scheduled_at);
  const day = toLocalInput(call.scheduled_at).slice(0, 10);
  const none = <span className="muted">Not given</span>;
  const row = (term: string, value: ReactNode) => (
    <div>
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
  // Everything is changed in the same window.
  const edit = (what: string) => (
    <Link to={`/calls/${call.id}/edit`} aria-label={`Edit ${what}`}>
      Edit
    </Link>
  );
  return (
    <div className="record-page">
      <BackLink to="/calls">Calls</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{call.title}</h1>
          <p className="muted">{call.topic || "No topic yet"}</p>
        </div>
        <div className="page-actions">
          <Link to={`/calls/${call.id}/edit`} className="button">
            Edit
          </Link>
          <button
            type="button"
            className="danger"
            disabled={remove.isPending}
            onClick={async () => {
              if (await ask(deleteMessage(call.title, ["Its summary and transcript are deleted too. The people on it stay in contacts."])))
                remove.mutate({ id: call.id, label: call.title });
            }}
          >
            Delete
          </button>
        </div>
      </div>
      <section className="card" aria-label="Call details">
        <div className="record-facts two first">
          <div>
            <h3>When</h3>
            <p className="big-day">{formatLongDay(day)}</p>
            <p className="muted">
              {at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}, {daysAway(day).replace(/^[A-Z]/, (l) => l.toLowerCase())}
            </p>
          </div>
          <div>
            <h3>Details</h3>
            <dl className="facts">
              {row("Status", <StatusBadge status={call.status} />)}
              {row("Project", project ? <Link to={`/projects/${project.id}`}>{project.name}</Link> : call.project_id ? "A project you don't manage" : <span className="muted">None</span>)}
              {row("Created by", call.created_by_name || none)}
            </dl>
          </div>
        </div>
      </section>
      <div className="record-row wide-first">
        <div className="record-column">
          <section className="card section">
            <div className="section-head">
              <h2>Summary</h2>
              {edit("the summary")}
            </div>
            {call.summary ? <p className="pre-line">{call.summary}</p> : <p className="empty">No summary yet.</p>}
          </section>
          <section className="card section">
            <div className="section-head">
              <h2>Transcript</h2>
              {edit("the transcript")}
            </div>
            {call.transcript ? <Transcript html={call.transcript} /> : <p className="empty">No transcript yet. Paste one with Edit.</p>}
          </section>
        </div>
        <section className="card section">
          <CallPeople call={call} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit call" onClose={() => navigate(`/calls/${call.id}`)}>
          <CallForm call={call} />
        </Dialog>
      )}
    </div>
  );
}

// A long transcript starts folded, so the page stays short.
function Transcript({ html }: { html: string }) {
  const long = html.replace(/<[^>]*>/g, "").length > 1500;
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={long && !open ? "folded" : undefined}>
        <RichText value={html} />
      </div>
      {long && (
        <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Show the whole transcript"}
        </button>
      )}
    </>
  );
}

// Who's on the call: add someone already in contacts, or a new person (who becomes a contact, best linked to their
// club or factory), and take people off.
function CallPeople({ call }: { call: Call }) {
  const { role } = useSignedIn();
  const directory = useContactDirectory();
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState("");
  const [adding, setAdding] = useState(false);
  const onCall = new Set(call.contact_ids);
  const people = (directory.data ?? []).filter((c) => onCall.has(c.id));

  const addExisting = useDbAction({
    tables: ["call_contacts"],
    run: async (contactId: string) => unwrap(await supabase.from("call_contacts").insert({ call_id: call.id, contact_id: contactId })),
    success: () => "Added them to the call.",
    failure: () => "Couldn't add them to the call",
  });
  const takeOff = useDbAction({
    tables: ["call_contacts"],
    run: async (contactId: string) => unwrap(await supabase.from("call_contacts").delete().eq("call_id", call.id).eq("contact_id", contactId)),
    success: () => "Took them off the call.",
    failure: () => "Couldn't take them off the call",
  });

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const choices = (directory.data ?? [])
    .filter((c) => !onCall.has(c.id))
    .filter((c) => {
      const text = `${fullName(c)} ${c.email ?? ""} ${c.linked.join(" ")}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .slice(0, 100);

  return (
    <>
      <h2>
        People <Count n={call.contact_ids.length} />
      </h2>
      {loadingState([directory]) ??
        (people.length ? (
          <ul className="people-list">
            {people.map((c) => (
              <li key={c.id}>
                <div>
                  {role === "admin" ? <Link to={`/contacts/${c.id}`} className="strong">{fullName(c)}</Link> : <span className="strong">{fullName(c)}</span>}
                  <span className="muted small block">{c.linked.length ? c.linked.join(", ") : "Not linked to a club or factory"}</span>
                  {c.email && <span className="muted small block">{c.email}</span>}
                </div>
                <button type="button" className="ghost small" aria-label={`Take ${fullName(c)} off the call`} disabled={takeOff.isPending} onClick={() => takeOff.mutate(c.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">No one on this call yet.</p>
        ))}
      <form
        className="inline-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (picked) addExisting.mutate(picked, { onSuccess: () => (setPicked(""), setSearch("")) });
        }}
      >
        <input type="search" aria-label="Find a contact" placeholder="Find a contact" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Contact to add" value={picked} onChange={(e) => setPicked(e.target.value)} disabled={directory.isPending}>
          <option value="">{choices.length ? `Choose from ${plural(choices.length, "contact")}…` : "No contact matches"}</option>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {fullName(c)}
              {c.linked.length ? ` (${c.linked.join(", ")})` : ""}
            </option>
          ))}
        </select>
        <button type="submit" disabled={!picked || addExisting.isPending}>
          Add to call
        </button>
        {!adding && (
          <button type="button" className="ghost" onClick={() => setAdding(true)}>
            Someone new…
          </button>
        )}
      </form>
      {adding && <NewPerson call={call} close={() => setAdding(false)} />}
    </>
  );
}

// A new person on the call: they're added to contacts, linked to their club or factory when chosen.
function NewPerson({ call, close }: { call: Call; close: () => void }) {
  const owners = useCallLinkOwners();
  const { notify } = useNotice();
  const add = useDbAction({
    tables: ["call_contacts"],
    run: async ({ person, owner }: { person: Record<string, string | boolean | null>; owner: string }) => {
      const [kind, ownerId] = owner ? owner.split(":") : [undefined, undefined];
      return unwrap(await supabase.rpc("add_call_contact", { call_id: call.id, person, owner_kind: kind, owner_id: ownerId }));
    },
    success: ({ person }) => `Added ${person.first_name} ${person.last_name} to the call and to contacts.`,
    failure: () => "Couldn't add them",
  });
  const organizations = (owners.data ?? []).filter((o) => o.kind === "organization");
  const factories = (owners.data ?? []).filter((o) => o.kind === "factory");
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        const v = formValues(e);
        if (!v.first_name?.trim() || !v.last_name?.trim()) return notify("error", "They need a first and last name.");
        add.mutate(
          {
            person: { first_name: v.first_name, last_name: v.last_name, email: orNull(v.email?.toLowerCase()), phone: orNull(v.phone), whatsapp: v.whatsapp === "on" },
            owner: v.owner ?? "",
          },
          { onSuccess: close },
        );
      }}
    >
      <h3>Someone new</h3>
      <div className="field-row">
        <label>
          <Needed>First name</Needed>
          <input name="first_name" required autoFocus autoComplete="off" maxLength={100} />
        </label>
        <label>
          <Needed>Last name</Needed>
          <input name="last_name" required autoComplete="off" maxLength={100} />
        </label>
      </div>
      <div className="field-row">
        <label>
          <Optional>Email</Optional>
          <EmailInput name="email" autoComplete="off" />
        </label>
        <label>
          <Optional>Phone</Optional>
          <input name="phone" type="tel" maxLength={50} autoComplete="off" placeholder="With the country code" />
        </label>
      </div>
      <label className="check">
        <input name="whatsapp" type="checkbox" />
        On WhatsApp
      </label>
      <label>
        Their club or factory
        <select name="owner" defaultValue="" disabled={owners.isPending}>
          <option value="">Not linked to one</option>
          {organizations.length > 0 && (
            <optgroup label="Organizations">
              {organizations.map((o) => (
                <option key={o.id} value={`organization:${o.id}`}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          )}
          {factories.length > 0 && (
            <optgroup label="Factories">
              {factories.map((o) => (
                <option key={o.id} value={`factory:${o.id}`}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <p className="muted small">Linking them to their club or factory keeps contacts tidy. Check they&apos;re not already in contacts first.</p>
      <div className="form-actions">
        <button type="submit" className="primary" disabled={add.isPending}>
          Add as a new contact
        </button>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// The calls a contact was or will be on, on a contact's or an athlete's page.
export function ContactCalls({ contactId }: { contactId: string }) {
  const calls = useCalls();
  const theirs = (calls.data ?? []).filter((c) => c.contact_ids.includes(contactId));
  return (
    <>
      <h2>
        Calls <Count n={theirs.length} />
      </h2>
      {loadingState([calls]) ??
        (theirs.length ? (
          <ul className="race-list">
            {theirs.map((c) => (
              <li key={c.id}>
                <span className="muted nowrap">{formatDateTime(c.scheduled_at)}</span>
                <Link to={`/calls/${c.id}`} className="strong">
                  {c.title}
                </Link>
                <StatusBadge status={c.status} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">
            No calls yet. <Link to="/calls/new">Add a call</Link>, then add them on its page.
          </p>
        ))}
    </>
  );
}
