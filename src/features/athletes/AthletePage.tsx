import { Link, useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { BackLink } from "../../components/ui";
import { useDeleteRecord } from "../../data/mutations";
import { useNotesAbout, type Athlete } from "../../data/queries";
import { fullName, plural } from "../../lib/format";
import { deleteMessage } from "../../lib/forms";
import { ContactCalls } from "../calls/CallsPage";
import { AthleteRaces } from "../events/AthleteRaces";
import { NotesSection } from "../notes/NotesSection";
import { AthleteForm } from "./AthleteForm";
import { AthleteHistory } from "./AthleteHistory";
import { AthletePhoto } from "./AthletePhoto";
import { AthleteSignIn } from "./AthleteSignIn";
import { AthleteFacts, AthleteSeason, AthleteTitle } from "./athletePageParts";

// Full page for one athlete, for admins and Marketing users: who they are and their season first, then their events and
// calls, then notes and history. Only admins see sign-ins (and make them), and delete athletes.
export function AthletePage({ athlete, editing }: { athlete: Athlete; editing: boolean }) {
  const navigate = useNavigate();
  const ask = useConfirm();
  const isAdmin = useSignedIn().role === "admin";
  const remove = useDeleteRecord("athletes");
  const notes = useNotesAbout("athlete_id", athlete.id);
  const label = fullName(athlete);
  const editTo = `/athletes/${athlete.id}/edit`;

  const confirmDelete = async () => {
    const noteCount = notes.data?.length ?? 0;
    const message = deleteMessage(label, [noteCount > 0 && `Its ${plural(noteCount, "note")} will be deleted too.`]);
    if (await ask(message)) remove.mutate({ id: athlete.id, label });
  };

  return (
    <div className="record-page athlete-page">
      <BackLink to="/athletes">Athletes</BackLink>
      <AthletePhoto
        athlete={athlete}
        actions={
          <>
            <Link to={editTo} className="button">
              Edit details
            </Link>
            {isAdmin && (
              <button type="button" className="danger" onClick={confirmDelete} disabled={remove.isPending}>
                Delete
              </button>
            )}
          </>
        }
      >
        <AthleteTitle athlete={athlete}>{isAdmin && <AthleteSignIn athlete={athlete} />}</AthleteTitle>
      </AthletePhoto>
      <section className="card" aria-label="Athlete details">
        <AthleteSeason athleteId={athlete.id} />
        <AthleteFacts athlete={athlete} editTo={editTo} />
      </section>
      <div className="record-row wide-first">
        <section className="card section">
          <AthleteRaces athleteId={athlete.id} />
        </section>
        <section className="card section">
          <ContactCalls contactId={athlete.contact_id} />
        </section>
      </div>
      <div className="record-row">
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
    </div>
  );
}
