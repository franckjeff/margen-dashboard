import { useId } from "react";
import { Dash, OrDash, Optional } from "../../components/ui";
import type { Athlete } from "../../data/queries";
import { ADULT_SIZES, JUNIOR_SIZES } from "../../lib/constants";
import { formatDate } from "../../lib/format";
import { orNull } from "../../lib/forms";

// What MARGEN keeps about an athlete, shared by the Athletes pages (admins and Marketing users) and an Athlete
// account's own page. Clubs, sponsors and status are MARGEN's to set (the database refuses them from an athlete), so
// `margen` adds those fields to the form. Clubs are just names, like sponsors.

export const STATUS_LABELS: Record<string, string> = { active: "Active", former: "Former" };

// A list typed one per line (clubs, sponsors) or separated by commas (disciplines).
const lines = (text: string | undefined) => (text ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
const commas = (text: string | undefined) => (text ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export type AthleteRow = Omit<Athlete, "id" | "created_at" | "clubs" | "sponsors" | "status"> & Partial<Pick<Athlete, "clubs" | "sponsors" | "status">>;

// The row a submitted form saves.
export function athleteRow(v: Record<string, string>, margen: boolean): AthleteRow {
  return {
    first_name: v.first_name,
    last_name: v.last_name,
    state: orNull(v.state),
    country: orNull(v.country),
    date_of_birth: orNull(v.date_of_birth),
    top_size: orNull(v.top_size),
    bottom_size: orNull(v.bottom_size),
    jersey_name: orNull(v.jersey_name),
    jersey_colors: orNull(v.jersey_colors),
    delivery_address: orNull(v.delivery_address),
    phone: orNull(v.phone),
    email: orNull(v.email),
    social_handle: orNull(v.social_handle),
    disciplines: commas(v.disciplines),
    ...(margen ? { clubs: lines(v.clubs), sponsors: lines(v.sponsors), status: v.status || "active" } : {}),
  };
}

export function AthleteInputs({ athlete, margen, autoFocus = true }: { athlete?: Athlete; margen: boolean; autoFocus?: boolean }) {
  return (
    <>
      <div className="field-row">
        <label>
          First name
          <input name="first_name" required autoFocus={autoFocus} autoComplete="off" maxLength={100} defaultValue={athlete?.first_name} />
        </label>
        <label>
          Last name
          <input name="last_name" required autoComplete="off" maxLength={100} defaultValue={athlete?.last_name} />
        </label>
      </div>
      <div className="field-row">
        <label>
          <Optional>State</Optional>
          <input name="state" autoComplete="off" defaultValue={athlete?.state ?? ""} placeholder="e.g. Hawaii" />
        </label>
        <label>
          <Optional>Country</Optional>
          <input name="country" autoComplete="off" defaultValue={athlete?.country ?? ""} placeholder="e.g. United States" />
        </label>
      </div>
      <div className="field-row">
        <label>
          <Optional>Date of birth</Optional>
          <input type="date" name="date_of_birth" defaultValue={athlete?.date_of_birth ?? ""} />
        </label>
        <label>
          <Optional>Disciplines</Optional>
          <input name="disciplines" autoComplete="off" defaultValue={athlete?.disciplines.join(", ") ?? ""} placeholder="e.g. OC1, V1, SUP" />
        </label>
      </div>
      <h3>Contact</h3>
      <div className="field-row">
        <label>
          <Optional>Email</Optional>
          <input type="email" name="email" autoComplete="off" maxLength={320} defaultValue={athlete?.email ?? ""} />
        </label>
        <label>
          <Optional>Phone</Optional>
          <input type="tel" name="phone" autoComplete="off" maxLength={50} defaultValue={athlete?.phone ?? ""} placeholder="With the country code, e.g. +1 808 555 0100" />
        </label>
      </div>
      <label>
        <Optional>Instagram or other social handle</Optional>
        <input name="social_handle" autoComplete="off" maxLength={100} defaultValue={athlete?.social_handle ?? ""} placeholder="e.g. @kailenny" />
      </label>
      <label>
        <Optional>Delivery address</Optional>
        <textarea name="delivery_address" rows={3} maxLength={500} defaultValue={athlete?.delivery_address ?? ""} />
      </label>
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
      {margen && (
        <>
          <h3>With MARGEN</h3>
          <div className="field-row">
            <label>
              <Optional>Clubs, one per line</Optional>
              <textarea name="clubs" rows={3} defaultValue={athlete?.clubs.join("\n") ?? ""} />
            </label>
            <label>
              <Optional>Sponsors, one per line</Optional>
              <textarea name="sponsors" rows={3} defaultValue={athlete?.sponsors.join("\n") ?? ""} />
            </label>
          </div>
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

// Every field, empty ones as a dash, so it's clear what's missing.
export function AthleteDetails({ athlete }: { athlete: Athlete }) {
  return (
    <>
      <dl className="details across">
        <Field label="Date of birth">{athlete.date_of_birth ? formatDate(athlete.date_of_birth) : <Dash />}</Field>
        <Field label="State">
          <OrDash>{athlete.state}</OrDash>
        </Field>
        <Field label="Country">
          <OrDash>{athlete.country}</OrDash>
        </Field>
        <Field label="Disciplines">{list(athlete.disciplines)}</Field>
        <Field label="Status">{STATUS_LABELS[athlete.status] ?? athlete.status}</Field>
      </dl>
      <h3>Contact</h3>
      <dl className="details across">
        <Field label="Email">{athlete.email ? <a href={`mailto:${athlete.email}`}>{athlete.email}</a> : <Dash />}</Field>
        <Field label="Phone">
          <OrDash>{athlete.phone}</OrDash>
        </Field>
        <Field label="Social handle">
          <OrDash>{athlete.social_handle}</OrDash>
        </Field>
        <Field label="Delivery address">{multiline(athlete.delivery_address)}</Field>
      </dl>
      <h3>Kit</h3>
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
      </dl>
      <h3>With MARGEN</h3>
      <dl className="details across">
        <Field label="Clubs">{list(athlete.clubs)}</Field>
        <Field label="Sponsors">{list(athlete.sponsors)}</Field>
      </dl>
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
// and the United States for other Americans.
export type Home = "hawaii" | "tahiti" | "usa";
export function homeOf(a: Pick<Athlete, "state" | "country">): Home | null {
  if (/hawai/i.test(a.state ?? "")) return "hawaii";
  if (/tahiti/i.test(a.state ?? "") || /^(french polynesia|tahiti)$/i.test(a.country?.trim() ?? "")) return "tahiti";
  if (/^(united states( of america)?|usa|us|u\.s\.a?\.?)$/i.test(a.country?.trim() ?? "")) return "usa";
  return null;
}

// The flag of where an athlete is from, or an empty space of the same width so names line up.
export function HomeFlag({ athlete }: { athlete: Pick<Athlete, "state" | "country"> }) {
  const home = homeOf(athlete);
  return (
    <span className="home-flag" title={home ? HOME_NAMES[home] : undefined}>
      {home === "hawaii" && <HawaiiFlag />}
      {home === "tahiti" && <TahitiFlag />}
      {home === "usa" && <UsaFlag />}
    </span>
  );
}
const HOME_NAMES: Record<Home, string> = { hawaii: "Hawaii", tahiti: "Tahiti", usa: "United States" };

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
