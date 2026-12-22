import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { Dialog } from "../../components/Dialog";
import { ListPage, SortHeader, type ListGroup } from "../../components/ListPage";
import { useNotice } from "../../components/Notice";
import { BackLink, Dash, FormButtons, Missing, OrDash, QueryGate, loadingState } from "../../components/ui";
import { saveAthlete, useDeleteRecord, useDeleteRecords, useSaveRecord, type AthleteSave } from "../../data/mutations";
import { countNotes, useAthletes, useNotesAbout, useUsers, type Athlete } from "../../data/queries";
import { fullName, addressMissing, addressMessage, place, plural } from "../../lib/format";
import { deleteManyMessage, deleteMessage, formValues } from "../../lib/forms";
import { NotesSection } from "../notes/NotesSection";
import { AthleteHistory } from "./AthleteHistory";
import { AthleteRaces } from "../events/AthleteRaces";
import { ContactCalls } from "../calls/CallsPage";
import { useConfirm } from "../../components/Confirm";
import { AthleteSignIn } from "./AthleteSignIn";
import { AthletePhoto } from "./AthletePhoto";
import { AthleteThumb } from "./AthleteThumb";
import { AthleteInputs, AthleteSections, HomeFlag, STATUS_LABELS, ageOn, athleteRow, homeOf } from "./athleteFields";

// The list's sections, by where athletes are from: Hawaii, then Tahiti, then Fiji, then the rest of the United States.
const HOME_GROUPS: ListGroup[] = [
  { key: "hawaii", label: "Hawaiians" },
  { key: "tahiti", label: "Tahitians" },
  { key: "fiji", label: "Fijians" },
  { key: "usa", label: "Americans" },
  { key: "other", label: "Others" },
];

function AthleteForm({ athlete }: { athlete?: Athlete }) {
  const save = useSaveRecord("athletes", (row, id) => saveAthlete(row as AthleteSave, id));
  const { notify } = useNotice();
  const back = athlete ? `/athletes/${athlete.id}` : "/athletes";
  return (
    <>
      <form
        className="stack"
        onSubmit={(event) => {
          const v = formValues(event);
          const row = athleteRow(v, true);
          if (!v.first_name?.trim() || !v.last_name?.trim()) return notify("error", "The athlete needs a first and last name.");
          const missing = addressMissing(v, { recipient: null, phone: "phone" });
          if (missing.length) return notify("error", addressMessage(missing));
          save.mutate({ row, id: athlete?.id, label: fullName({ first_name: v.first_name, last_name: v.last_name }) });
        }}
      >
        <AthleteInputs athlete={athlete} margen />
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
  const isAdmin = useSignedIn().role === "admin";
  const canDelete = isAdmin;
  const athletes = useAthletes();
  // Sign-ins are shown to admins only, as on an athlete's page.
  const users = useUsers({ enabled: isAdmin });
  const signInOf = (a: Athlete) => {
    const account = users.data?.find((u) => u.role === "athlete" && u.athlete_id === a.id);
    return account ? (account.disabled_at ? "Sign-in disabled" : "Can sign in") : "No";
  };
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
        groups={HOME_GROUPS}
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
            <SortHeader column="age" className="num">
              Age
            </SortHeader>
            <SortHeader column="state">Region</SortHeader>
            <SortHeader column="country">Country</SortHeader>
            <SortHeader column="status">Status</SortHeader>
            {isAdmin && <SortHeader column="sign_in">Can sign in</SortHeader>}
          </>
        }
        rows={all.map((a) => {
          const age = ageOn(a.date_of_birth);
          return {
          key: a.id,
          group: homeOf(a) ?? "other",
          to: `/athletes/${a.id}`,
          label: fullName(a),
          search: `${fullName(a)} ${place(a)} ${a.clubs.join(" ")} ${a.sponsors.join(" ")} ${a.disciplines.join(" ")} ${a.jersey_name ?? ""}`.toLowerCase(),
          sort: {
            first_name: a.first_name,
            last_name: a.last_name,
            age,
            state: a.state,
            country: a.country,
            status: STATUS_LABELS[a.status],
            sign_in: isAdmin ? signInOf(a) : null,
          },
          cells: (
            <>
              <td>
                <AthleteThumb athlete={a} photoId={a.small_photo_id} to={`/athletes/${a.id}`} />
                <HomeFlag athlete={a} />
                <Link to={`/athletes/${a.id}`} className="strong">
                  {a.first_name}
                </Link>
              </td>
              <td>{a.last_name}</td>
              <td className="num">{age ?? <Dash />}</td>
              <td>
                <OrDash>{a.state}</OrDash>
              </td>
              <td>
                <OrDash>{a.country}</OrDash>
              </td>
              <td>
                <span className={a.status === "active" ? "badge active-badge" : "badge tone-muted"}>{STATUS_LABELS[a.status] ?? a.status}</span>
              </td>
              {isAdmin && (
                <td>
                  {users.data ? (
                    signInOf(a) === "No" ? (
                      <span className="muted">No</span>
                    ) : (
                      <span className={`status ${signInOf(a) === "Can sign in" ? "tone-success" : "tone-muted"}`}>{signInOf(a) === "Can sign in" ? "Yes" : "Disabled"}</span>
                    )
                  ) : (
                    <Dash />
                  )}
                </td>
              )}
            </>
          ),
          };
        })}
      />
    </>
  );
}

// Full page for one athlete, laid out like the organization and contact pages.
// Whether the athlete can sign in to see and update their own page, as People shows it for a club or factory (admins
// only: only they see sign-ins and make them). Their sign-in is an Athlete account linked to them and their contact.
function AthletePage({ athlete, editing }: { athlete: Athlete; editing: boolean }) {
  const navigate = useNavigate();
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
        <AthletePhoto athlete={athlete} />
        <div className="title-block">
          <h1>{label}</h1>
          <p className="muted">{place(athlete) || "No location yet"}</p>
          {canDelete && (
            <p className="people-badges">
              <AthleteSignIn athlete={athlete} />
            </p>
          )}
        </div>
        {canDelete && (
          <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending}>
            Delete
          </button>
        )}
      </div>
      {/* Full-width blocks, one under the other, like every record page. */}
      <div className="detail-grid stacked titles-outside">
        {/* Each section's Edit opens a window over the page. */}
        <AthleteSections athlete={athlete} editTo={`/athletes/${athlete.id}/edit`} />
        <section className="card section half">
          <AthleteRaces athleteId={athlete.id} />
        </section>
        <section className="card section half">
          <ContactCalls contactId={athlete.contact_id} />
        </section>
        <section className="card section">
          <NotesSection subject={{ athlete_id: athlete.id }} />
        </section>
        <section className="card section">
          <AthleteHistory athleteId={athlete.id} />
        </section>
      </div>
      {editing && (
        <Dialog title="Edit athlete" onClose={() => navigate(`/athletes/${athlete.id}`)}>
          <AthleteForm athlete={athlete} />
        </Dialog>
      )}
    </>
  );
}
