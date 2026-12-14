import { Needed } from "../../components/ui";
import { useState, type ReactNode } from "react";

type Named = { id: string; name: string; state?: string | null; country?: string | null };

// A name as compared for duplicates: lower case, without accents, spaces or punctuation, so "Lanikai C.C." and
// "lanikai cc" are the same name. The database's organizations_name_key index refuses the same, except accents.
export const nameKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

// Words too common in club names to say two names are alike.
const COMMON = new Set(["club", "canoe", "outrigger", "team", "the", "and", "association", "paddling", "paddlers", "racing", "rowing", "kayak", "sports", "hui", "ohana", "of", "va'a", "vaa", "waa"]);
const words = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !COMMON.has(w));

// How many single-letter changes turn one word into the other (for typos such as Lanikia / Lanikai).
function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

// The organizations already named like `name`: the same name (a duplicate, refused), then names that contain it or
// share a distinctive word with it, or differ by a typo. `except` leaves out the organization being edited.
export function likeNamed<T extends Named>(name: string, orgs: T[], except?: string): { same?: T; similar: T[] } {
  const key = nameKey(name);
  if (key.length < 3) return { similar: [] };
  const mine = words(name);
  const others = orgs.filter((o) => o.id !== except);
  const same = others.find((o) => nameKey(o.name) === key);
  const similar = others.filter((o) => {
    if (o === same) return false;
    const theirs = nameKey(o.name);
    if (theirs.includes(key) || key.includes(theirs)) return true;
    const ow = words(o.name);
    return mine.some((w) => ow.some((v) => v === w || (w.length >= 5 && distance(w, v) <= (w.length >= 6 ? 2 : 1))));
  });
  return { same, similar: similar.slice(0, 5) };
}

// A Name field that, as you type, lists the organizations already named alike, so nobody adds one twice. `act`
// is what each one offers instead (use it, or open it). Gives the parent whether the name is a duplicate.
export function OrganizationNameField<T extends Named>({
  orgs,
  defaultValue = "",
  except,
  act,
  autoFocus,
}: {
  orgs: T[];
  defaultValue?: string;
  except?: string;
  act: (org: T) => ReactNode;
  autoFocus?: boolean;
}) {
  const [name, setName] = useState(defaultValue);
  const { same, similar } = likeNamed(name, orgs, except);
  const place = (o: T) => [o.state, o.country].filter(Boolean).join(", ");
  return (
    <>
      <label>
        <Needed>Name</Needed>
        <input
          name="name"
          required
          autoFocus={autoFocus}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Outrigger Canoe Club"
          aria-invalid={same ? true : undefined}
        />
      </label>
      {same && (
        <div className="name-check duplicate" role="alert">
          <strong>{same.name}</strong>
          {place(same) && <span className="muted small"> · {place(same)}</span>} is already an organization, so it can&apos;t be added again.{" "}
          {act(same)}
        </div>
      )}
      {similar.length > 0 && (
        <div className="name-check">
          <span className="small">{same ? "Also named alike:" : "Already in the Dashboard, named alike. Is it one of these?"}</span>
          <ul>
            {similar.map((o) => (
              <li key={o.id}>
                <span>
                  {o.name}
                  {place(o) && <span className="muted small"> · {place(o)}</span>}
                </span>{" "}
                {act(o)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

// Whether a name is already taken, for a form's submit: the organization with the same name, if any.
export const duplicateOf = <T extends Named>(name: string, orgs: T[], except?: string) => likeNamed(name, orgs, except).same;
