import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, FormButtons, Missing, OrDash, Optional, PanelHead, QueryGate, loadingState } from "../../components/ui";
import { useDeleteRecord, useDeleteRecords, useSaveRecord } from "../../data/mutations";
import { countNotes, useAthletes, useNotesAbout, type Athlete } from "../../data/queries";
import { formatDate, fullName, place, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues, orNull } from "../../lib/forms";
import { NotesSection } from "../notes/NotesSection";
import { useConfirm } from "../../components/Confirm";

function AthleteForm({ athlete }: { athlete?: Athlete }) {
  const save = useSaveRecord("athletes");
  const { notify } = useNotice();
  const back = athlete ? `/athletes/${athlete.id}` : "/athletes";
  return (
    <>
      {athlete && <PanelHead title="Edit athlete" close={back} />}
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = { first_name: v.first_name, last_name: v.last_name, state: orNull(v.state), country: orNull(v.country) };
          if (!row.first_name || !row.last_name) return notify("error", "The athlete needs a first and last name.");
          save.mutate({ row, id: athlete?.id, label: fullName(row) });
        }}
      >
        <label>
          First name
          <input name="first_name" required autoFocus autoComplete="off" defaultValue={athlete?.first_name} />
        </label>
        <label>
          Last name
          <input name="last_name" required autoComplete="off" defaultValue={athlete?.last_name} />
        </label>
        <label>
          <Optional>State</Optional>
          <input name="state" autoComplete="off" defaultValue={athlete?.state ?? ""} placeholder="e.g. Hawaii" />
        </label>
        <label>
          <Optional>Country</Optional>
          <input name="country" autoComplete="off" defaultValue={athlete?.country ?? ""} placeholder="e.g. United States" />
        </label>
        <FormButtons label={athlete ? "Save changes" : "Add athlete"} cancel={back} busy={save.isPending} />
      </form>
    </>
  );
}

// Adding an athlete happens in a window over the list (#/athletes/new); it opens the new one's page.
function AddAthlete() {
  const navigate = useNavigate();
  return (
    <Dialog title="Add athlete" onClose={() => navigate("/athletes")}>
      <AthleteForm />
    </Dialog>
  );
}

export function AthletesPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const ask = useConfirm();
  // Marketing users add and edit athletes, but only admins delete them.
  const canDelete = useSignedIn().role === "admin";
  const athletes = useAthletes();
  const removeMany = useDeleteRecords("athletes", "athletes");

  // A selected athlete gets its own page; adding one (#/athletes/new) opens a window over the list.
  if (id && id !== "new") {
    return (
      <QueryGate queries={[athletes]}>
        {() => {
          const athlete = athletes.data!.find((a) => a.id === id);
          return athlete ? <AthletePage athlete={athlete} editing={editing} /> : <Missing back="/athletes" backLabel="Athletes" what="athlete" />;
        }}
      </QueryGate>
    );
  }

  const all = athletes.data ?? [];
  return (
    <>
      {id === "new" && <AddAthlete />}
      <ListPage
        title="Athletes"
        count={all.length}
        newTo="/athletes/new"
        newLabel="Add"
        placeholder="Search athletes"
        loading={loadingState([athletes])}
        deletion={
          canDelete
            ? {
                nouns: "athletes",
                busy: removeMany.isPending,
                onDelete: async (ids, done) => {
                  const picked = all.filter((a) => ids.includes(a.id));
                  const noteCount = await countNotes("athlete_id", ids);
                  const message = deleteManyMessage(picked.map(fullName), "athletes", [noteCount > 0 && `${plural(noteCount, "note")} will be deleted too.`]);
                  if (await ask(message)) removeMany.mutate(picked.map((a) => ({ id: a.id, label: fullName(a) })), { onSettled: done });
                },
              }
            : undefined
        }
        head={
          <>
            <SortHeader column="first_name">First name</SortHeader>
            <SortHeader column="last_name">Last name</SortHeader>
            <SortHeader column="state">State</SortHeader>
            <SortHeader column="country">Country</SortHeader>
          </>
        }
        rows={all.map((a) => ({
          key: a.id,
          to: `/athletes/${a.id}`,
          label: fullName(a),
          search: `${fullName(a)} ${place(a)}`.toLowerCase(),
          sort: { first_name: a.first_name, last_name: a.last_name, state: a.state, country: a.country },
          cells: (
            <>
              <td>
                <Link to={`/athletes/${a.id}`} className="strong">
                  {a.first_name}
                </Link>
              </td>
              <td>{a.last_name}</td>
              <td>
                <OrDash>{a.state}</OrDash>
              </td>
              <td>
                <OrDash>{a.country}</OrDash>
              </td>
            </>
          ),
        }))}
      />
    </>
  );
}

// Full page for one athlete, laid out like the organization and contact pages.
function AthletePage({ athlete, editing }: { athlete: Athlete; editing: boolean }) {
  const ask = useConfirm();
  const canDelete = useSignedIn().role === "admin";
  const remove = useDeleteRecord("athletes");
  const notes = useNotesAbout("athlete_id", athlete.id);
  const label = fullName(athlete);

  const confirmDelete = async () => {
    const noteCount = notes.data?.length ?? 0;
    const message = deleteMessage(label, [noteCount > 0 && `Its ${plural(noteCount, "note")} will be deleted too.`]);
    if (await ask(message)) remove.mutate({ id: athlete.id, label });
  };

  return (
    <>
      <BackLink to="/athletes">Athletes</BackLink>
      <div className="page-head">
        <div className="title-block">
          <h1>{label}</h1>
          <p className="muted">{place(athlete) || "No location yet"}</p>
        </div>
        {!editing && (
          <>
            <Link to={`/athletes/${athlete.id}/edit`} className="button">
              Edit
            </Link>
            {canDelete && (
              <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending}>
                Delete
              </button>
            )}
          </>
        )}
      </div>
      {/* Full-width blocks, one under the other, like every record page. */}
      <div className="detail-grid stacked">
        <section className="card section">
          {editing ? (
            <AthleteForm athlete={athlete} />
          ) : (
            <>
              <h2>Details</h2>
              <dl className="details across">
                <div>
                  <dt>State</dt>
                  <dd>
                    <OrDash>{athlete.state}</OrDash>
                  </dd>
                </div>
                <div>
                  <dt>Country</dt>
                  <dd>
                    <OrDash>{athlete.country}</OrDash>
                  </dd>
                </div>
                <div>
                  <dt>Added</dt>
                  <dd>{formatDate(athlete.created_at)}</dd>
                </div>
              </dl>
            </>
          )}
        </section>
        <section className="card section">
          <NotesSection subject={{ athlete_id: athlete.id }} />
        </section>
      </div>
    </>
  );
}
