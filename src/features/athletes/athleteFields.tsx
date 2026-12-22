import { useId, type ReactNode } from "react";
import { Link } from "react-router";
import { Dash, OrDash, Optional, Needed } from "../../components/ui";
import type { AthleteSave } from "../../data/mutations";
import type { Athlete } from "../../data/queries";
import { ADDRESS_FIELDS, ADULT_SIZES, JUNIOR_SIZES } from "../../lib/constants";
import { addressLines, formatDate, place } from "../../lib/format";
import { AddressFields, Phone, PhoneInputs } from "../contacts/ContactDetails";
import { orNull } from "../../lib/forms";

// What MARGEN keeps about an athlete, shared by the Athletes pages (admins and Marketing users) and an Athlete
// account's own page. An athlete keeps their own clubs and sponsors; their status is MARGEN's to set (the database
// refuses it from an athlete), so `margen` adds that field to the form. Clubs are just names, like sponsors.

export const STATUS_LABELS: Record<string, string> = { active: "Active", former: "Former" };

// A list typed one per line (clubs, sponsors) or separated by commas (disciplines).
const lines = (text: string | undefined) => (text ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
const commas = (text: string | undefined) => (text ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function athleteRow(v: Record<string, string>, margen: boolean): AthleteSave {
  return {
    person: {
      first_name: v.first_name,
      last_name: v.last_name,
      email: orNull(v.email),
      phone: orNull(v.phone),
      whatsapp: v.whatsapp === "on",
      ...Object.fromEntries(ADDRESS_FIELDS.map((f) => [f, orNull(v[f])])),
    },
    profile: {
      date_of_birth: orNull(v.date_of_birth),
      top_size: orNull(v.top_size),
      bottom_size: orNull(v.bottom_size),
      jersey_name: orNull(v.jersey_name),
      jersey_colors: orNull(v.jersey_colors),
      social_handle: orNull(v.social_handle),
      disciplines: commas(v.disciplines),
      clubs: lines(v.clubs),
      sponsors: lines(v.sponsors),
      ...(margen ? { status: v.status || "active" } : {}),
    },
  };
}

export function AthleteInputs({ athlete, margen, autoFocus = true }: { athlete?: Partial<Athlete>; margen: boolean; autoFocus?: boolean }) {
  return (
    <>
      <div className="field-row">
        <label>
          <Needed>First name</Needed>
          <input name="first_name" required autoFocus={autoFocus} autoComplete="off" maxLength={100} defaultValue={athlete?.first_name} />
        </label>
        <label>
          <Needed>Last name</Needed>
          <input name="last_name" required autoComplete="off" maxLength={100} defaultValue={athlete?.last_name} />
        </label>
      </div>
      <div className="field-row">
        <label>
          <Optional>Date of birth</Optional>
          <input type="date" name="date_of_birth" defaultValue={athlete?.date_of_birth ?? ""} />
        </label>
        <label>
          <Optional>Disciplines</Optional>
          <input name="disciplines" autoComplete="off" defaultValue={athlete?.disciplines?.join(", ") ?? ""} placeholder="e.g. OC1, V1, SUP" />
        </label>
      </div>
      <h3>Contact</h3>
      <div className="field-row">
        <label>
          <Optional>Email</Optional>
          <input type="email" name="email" autoComplete="off" maxLength={320} defaultValue={athlete?.email ?? ""} />
        </label>
        <label>
          <Optional>Instagram or other social handle</Optional>
          <input name="social_handle" autoComplete="off" maxLength={100} defaultValue={athlete?.social_handle ?? ""} placeholder="e.g. @kailenny" />
        </label>
      </div>
      <PhoneInputs contact={athlete && { phone: athlete.phone ?? null, whatsapp: athlete.whatsapp ?? false }} />
      <AddressFields values={Object.fromEntries(ADDRESS_FIELDS.map((f) => [f, athlete?.[f] ?? null]))} recipient="person" />
      <h3>Kit</h3>
      <div className="field-row">
        <label>
          <Optional>Top size</Optional>
          <select name="top_size" defaultValue={athlete?.top_size ?? ""}>
            <option value="">Not known</option>
            <optgroup label="Adult">
              {ADULT_SIZES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </optgroup>
            <optgroup label="Junior">
              {JUNIOR_SIZES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <label>
          <Optional>Bottom size</Optional>
          <input name="bottom_size" autoComplete="off" maxLength={100} defaultValue={athlete?.bottom_size ?? ""} placeholder="e.g. M, 32, or waist and hip in cm" />
        </label>
      </div>
      <div className="field-row">
        <label>
          <Optional>Name on jersey</Optional>
          <input name="jersey_name" autoComplete="off" maxLength={100} defaultValue={athlete?.jersey_name ?? ""} />
        </label>
        <label>
          <Optional>Jersey colors</Optional>
          <input name="jersey_colors" autoComplete="off" maxLength={300} defaultValue={athlete?.jersey_colors ?? ""} placeholder="e.g. Black/ White/ Hi-Vis Yellow" />
        </label>
      </div>
      <h3>Clubs &amp; sponsors</h3>
      <div className="field-row">
        <label>
          <Optional>Clubs, one per line</Optional>
          <textarea name="clubs" rows={3} defaultValue={athlete?.clubs?.join("\n") ?? ""} />
        </label>
        <label>
          <Optional>Sponsors, one per line</Optional>
          <textarea name="sponsors" rows={3} defaultValue={athlete?.sponsors?.join("\n") ?? ""} />
        </label>
      </div>
      {margen && (
        <>
          <div className="field-row">
            <label>
              Status
              <select name="status" defaultValue={athlete?.status ?? "active"}>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
    </>
  );
}

const list = (items: string[]) => (items.length ? items.join(", ") : <Dash />);
const multiline = (text: string | null) => (text ? <span className="pre-line">{text}</span> : <Dash />);
const AddressLines = ({ lines }: { lines: string[] }) => (lines.length ? <span className="pre-line">{lines.join("\n")}</span> : <Dash />);

// An athlete's details as four sections, two by two on wide screens: who they are beside who they're with, then
// how to reach them beside their kit. Every field shows, empty ones as a dash, so it's clear what's missing. Each
// section's Edit opens the same window, at editTo; an athlete's own page passes marginNote, shown under their details.
export function AthleteSections({ athlete, editTo, marginNote }: { athlete: Athlete; editTo: string; marginNote?: ReactNode }) {
  const section = (title: string, body: ReactNode, editable = true) => (
    <section className="card section half">
      <div className="section-head">
        <h2>{title}</h2>
        {editable && (
          <Link to={editTo} className="button small" aria-label={`Edit ${title.toLowerCase()}`}>
            Edit
          </Link>
        )}
      </div>
      {body}
    </section>
  );
  return (
    <>
      {section(
        "Athlete details",
        <>
        <dl className="details across">
        <Field label="First name">{athlete.first_name}</Field>
        <Field label="Last name">{athlete.last_name}</Field>
        <Field label="Date of birth">{athlete.date_of_birth ? formatDate(athlete.date_of_birth) : <Dash />}</Field>
        <Field label="From">
          <OrDash>{place(athlete)}</OrDash>
        </Field>
        <Field label="Disciplines">{list(athlete.disciplines)}</Field>
        <Field label="Status">{STATUS_LABELS[athlete.status] ?? athlete.status}</Field>
        </dl>
        {marginNote}
        </>,
      )}
      {section(
        "Clubs & sponsors",
        <>
          <dl className="details across">
            <Field label="Clubs">{list(athlete.clubs)}</Field>
            <Field label="Sponsors">{list(athlete.sponsors)}</Field>
          </dl>
        </>,
      )}
      {section(
        "Contact",
        <dl className="details across">
        <Field label="Email">{athlete.email ? <a href={`mailto:${athlete.email}`}>{athlete.email}</a> : <Dash />}</Field>
        <Field label="Phone">
          <Phone contact={athlete} />
        </Field>
        <Field label="Social handle">
          <OrDash>{athlete.social_handle}</OrDash>
        </Field>
        <Field label="Delivery address">
          <AddressLines lines={addressLines(athlete)} />
        </Field>
        </dl>,
      )}
      {section(
        "Kit",
        <dl className="details across">
        <Field label="Top size">
          <OrDash>{athlete.top_size}</OrDash>
        </Field>
        <Field label="Bottom size">{multiline(athlete.bottom_size)}</Field>
        <Field label="Name on jersey">
          <OrDash>{athlete.jersey_name}</OrDash>
        </Field>
        <Field label="Jersey colors">
          <OrDash>{athlete.jersey_colors}</OrDash>
        </Field>
        </dl>,
      )}
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// An athlete's age in whole years on a given day (today by default), from their date of birth (YYYY-MM-DD).
export function ageOn(dateOfBirth: string | null, today = new Date()): number | null {
  const m = dateOfBirth?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const hadBirthday = today.getMonth() + 1 > month || (today.getMonth() + 1 === month && today.getDate() >= day);
  return today.getFullYear() - year - (hadBirthday ? 0 : 1);
}

// Where an athlete is from, for the flag beside their name: Hawaii by state, Tahiti by state or by French Polynesia,
// the United States for other Americans, and Fiji.
export type Home = "hawaii" | "tahiti" | "usa" | "fiji";
export function homeOf(a: Pick<Athlete, "state" | "country">): Home | null {
  if (/hawai/i.test(a.state ?? "")) return "hawaii";
  if (/tahiti/i.test(a.state ?? "") || /^(french polynesia|tahiti)$/i.test(a.country?.trim() ?? "")) return "tahiti";
  if (/^(united states( of america)?|usa|us|u\.s\.a?\.?)$/i.test(a.country?.trim() ?? "")) return "usa";
  if (/^(fiji|fj)$/i.test(a.country?.trim() ?? "")) return "fiji";
  return null;
}

// The flag of where an athlete is from, or an empty space of the same width so names line up.
export function HomeFlag({ athlete }: { athlete: Pick<Athlete, "state" | "country"> }) {
  return <Flag home={homeOf(athlete)} />;
}
export function Flag({ home }: { home: Home | null }) {
  return (
    <span className="home-flag" title={home ? HOME_NAMES[home] : undefined}>
      {home === "hawaii" && <HawaiiFlag />}
      {home === "tahiti" && <TahitiFlag />}
      {home === "usa" && <UsaFlag />}
      {home === "fiji" && <FijiFlag />}
    </span>
  );
}
const HOME_NAMES: Record<Home, string> = { hawaii: "Hawaii", tahiti: "Tahiti", usa: "United States", fiji: "Fiji" };

// Thirteen red and white stripes, with the stars on blue (as dots, at this size).
function UsaFlag() {
  return (
    <svg viewBox="0 0 38 20" width="23" height="12" role="img" aria-label="United States flag">
      <rect width="38" height="20" fill="#fff" />
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} y={(i * 2 * 20) / 13} width="38" height={20 / 13} fill="#b22234" />
      ))}
      <rect width="15.2" height={(7 * 20) / 13} fill="#3c3b6e" />
      {Array.from({ length: 4 }, (_, row) =>
        Array.from({ length: 5 }, (_, col) => <circle key={`${row}-${col}`} cx={1.6 + col * 3} cy={1.6 + row * 2.6} r="0.55" fill="#fff" />),
      )}
      <rect width="38" height="20" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
    </svg>
  );
}

// Eight stripes, white, red and blue, under the Union Jack.
function HawaiiFlag() {
  const stripes = ["#fff", "#c8102e", "#012169", "#fff", "#c8102e", "#012169", "#fff", "#c8102e"];
  return (
    <svg viewBox="0 0 60 30" width="24" height="12" role="img" aria-label="Hawaii flag">
      {stripes.map((fill, i) => (
        <rect key={i} x="0" y={i * 3.75} width="60" height="3.75" fill={fill} />
      ))}
      <g transform="scale(0.5)">
        <rect width="60" height="30" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#c8102e" strokeWidth="2" />
        <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" strokeWidth="6" />
      </g>
      <rect width="60" height="30" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
    </svg>
  );
}

// Light blue, with the Union Jack at the top left and the shield on the right: a red band with a gold lion over a
// red cross on white (its quarters' sugar cane, palm, dove and bananas are too small to show at this size).
function FijiFlag() {
  const clip = useId();
  return (
    <svg viewBox="0 0 60 30" width="24" height="12" role="img" aria-label="Fiji flag">
      <rect width="60" height="30" fill="#68bfe5" />
      {/* The Union Jack's quarter (in its own, unscaled units), so its diagonals stop at its edges. */}
      <clipPath id={clip}>
        <rect width="60" height="30" />
      </clipPath>
      <g transform="scale(0.5)" clipPath={`url(#${clip})`}>
        <rect width="60" height="30" fill="#012169" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
        <path d="M0,0 L60,30 M60,0 L0,30" stroke="#c8102e" strokeWidth="2" />
        <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
        <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" strokeWidth="6" />
      </g>
      <path d="M38,6 h12 v10 q0,7 -6,9 q-6,-2 -6,-9 z" fill="#fff" stroke="#fff" strokeWidth="0.8" />
      <rect x="38" y="6" width="12" height="3.4" fill="#ce1126" />
      <circle cx="44" cy="7.7" r="1.1" fill="#ffd100" />
      <path d="M44,9.4 v15.2 M38,15.5 h12" stroke="#ce1126" strokeWidth="1.6" />
      <rect width="60" height="30" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
    </svg>
  );
}

// The flag of French Polynesia, flown as Tahiti's: red, white (twice as tall) and red, with the emblem on the white
// band: a gold sun over blue and white waves, and a red canoe carrying five stars.
function TahitiFlag() {
  const clip = useId();
  const rays = Array.from({ length: 9 }, (_, i) => (Math.PI * (i + 0.5)) / 9);
  return (
    <svg viewBox="0 0 36 24" width="18" height="12" role="img" aria-label="Tahiti flag">
      <rect width="36" height="24" fill="#e4002b" />
      <rect y="6" width="36" height="12" fill="#fff" />
      <clipPath id={clip}>
        <circle cx="18" cy="12" r="5.4" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect x="12" y="6" width="12" height="6.2" fill="#ffcd00" />
        {rays.map((a, i) => (
          <line key={i} x1="18" y1="12.2" x2={18 + 7 * Math.cos(a)} y2={12.2 - 7 * Math.sin(a)} stroke="#fff" strokeWidth="0.7" />
        ))}
        <rect x="12" y="12.2" width="12" height="6" fill="#0033a0" />
        <path d="M12,14.2 q1.5,-0.8 3,0 t3,0 t3,0 t3,0 M12,16.2 q1.5,-0.8 3,0 t3,0 t3,0 t3,0" fill="none" stroke="#fff" strokeWidth="0.8" />
      </g>
      <path d="M13.6,11.6 h8.8 l-1.2,1.4 h-6.4 z" fill="#e4002b" />
      {[15, 16.5, 18, 19.5, 21].map((x) => (
        <circle key={x} cx={x} cy="10.6" r="0.5" fill="#e4002b" />
      ))}
      <rect width="36" height="24" fill="none" stroke="rgba(0,0,0,0.25)" strokeWidth="1" />
    </svg>
  );
}
