import { useState, type DragEvent, type ReactNode } from "react";
import { useConfirm } from "../../components/Confirm";
import { Dialog } from "../../components/Dialog";
import { useNotice } from "../../components/Notice";
import { useDbAction } from "../../data/mutations";
import type { Athlete } from "../../data/queries";
import { fullName } from "../../lib/format";
import { PHOTO_TYPES, cutPhoto, readPhoto, type Crop } from "../../lib/photoCrop";
import { uploadAthletePhoto } from "../../lib/pictures";
import { messageOf, supabase, unwrap } from "../../lib/supabase";
import { readViewAs } from "../../lib/viewAs";
import { PhotoSquare, usePhotoLink } from "./AthleteThumb";
import { PhotoCropper } from "./PhotoCropper";

type Chosen = Awaited<ReturnType<typeof readPhoto>>;

// An athlete's profile photo at the top of their page (see the athlete_photos migration): added, changed and removed by
// admins, Marketing users and the athlete themselves. Whatever they choose is cut to the same square first.
// It draws the page's whole head: the photo, the name beside it (children), then its buttons with the page's own (actions).
export function AthletePhoto({ athlete, actions, children }: { athlete: Athlete; actions?: ReactNode; children?: ReactNode }) {
  const { notify } = useNotice();
  const ask = useConfirm();
  const link = usePhotoLink(athlete.photo_id);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [reading, setReading] = useState(false);
  const [large, setLarge] = useState(false);
  const [over, setOver] = useState(false);
  const canChange = !readViewAs();
  const name = fullName(athlete);

  const save = useDbAction({
    tables: ["athletes", "event_athletes"],
    run: async ({ photo, crop }: { photo: Chosen; crop: Crop }) => uploadAthletePhoto(await cutPhoto(photo, crop), athlete.id),
    success: () => "Photo saved.",
    failure: () => "Couldn't save the photo",
  });
  const remove = useDbAction({
    tables: ["athletes", "event_athletes"],
    run: async () => unwrap(await supabase.rpc("remove_athlete_photo", { athlete: athlete.id })),
    success: () => "Photo removed.",
    failure: () => "Couldn't remove the photo",
  });
  const busy = reading || save.isPending || remove.isPending;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      setChosen(await readPhoto(file));
    } catch (error) {
      notify("error", messageOf(error));
    } finally {
      setReading(false);
    }
  };
  // Lets go of the original, which can take a lot of memory.
  const close = () => {
    setChosen(null);
    chosen?.image.close();
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!busy) void choose(e.dataTransfer.files[0]);
  };

  return (
    <div
      className={`athlete-head${over ? " drop-over" : ""}`}
      {...(canChange && {
        onDragOver: (e: DragEvent) => {
          e.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: drop,
      })}
    >
      <div className="athlete-photo">
        {link ? (
          <button type="button" className="photo-open" aria-label={`Open ${name}'s photo larger`} onClick={() => setLarge(true)}>
            <PhotoSquare athlete={athlete} link={link} />
          </button>
        ) : (
          <PhotoSquare athlete={athlete} link={link} />
        )}
      </div>
      {children}
      <div className="page-actions">
        {canChange && (
          <>
            <label className={`button photo-choose${busy ? " disabled" : ""}`}>
              {reading ? "Opening…" : athlete.photo_id ? "Change photo" : "Add photo"}
              <input
                type="file"
                className="sr-only"
                accept={PHOTO_TYPES.join(",")}
                disabled={busy}
                onChange={(e) => {
                  void choose(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {athlete.photo_id && (
              <button
                type="button"
                className="ghost"
                disabled={busy}
                onClick={async () => {
                  if (await ask(`Remove ${name}'s photo?\n\nThe photo is deleted. You can add another one at any time.`)) remove.mutate(undefined);
                }}
              >
                {remove.isPending ? "Removing…" : "Remove photo"}
              </button>
            )}
          </>
        )}
        {actions}
      </div>
      {chosen && (
        <PhotoCropper
          photo={chosen}
          busy={save.isPending}
          onCancel={close}
          onSave={(crop) => save.mutate({ photo: chosen, crop }, { onSuccess: close })}
        />
      )}
      {large && link && (
        <Dialog title={name} onClose={() => setLarge(false)}>
          <img className="photo-large" src={link} alt={`${name}'s profile photo`} />
        </Dialog>
      )}
    </div>
  );
}
