import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router";
import { todayIso } from "../../components/DatePicker";
import { daysAway } from "../../components/StepLine";
import { useAthleteRaces, type Athlete } from "../../data/queries";
import { addressLines, formatDay, fullName, plural } from "../../lib/format";
import { Phone } from "../contacts/ContactDetails";
import { HomeFlag, STATUS_LABELS, ageOn, homeOf } from "./athleteFields";
import { seasonOf } from "./season";

// The parts of an athlete's page that admins and Marketing users share with the athlete's own page.

// The name with who they are under it: where they're from and their age, what they race, and tags such as Active.
export function AthleteTitle({ athlete, children }: { athlete: Athlete; children?: ReactNode }) {
  const age = ageOn(athlete.date_of_birth);
  const from = [athlete.city, athlete.state || athlete.country].filter(Boolean).join(", ");
  return (
    <div className="title-block">
      <div className="athlete-name">
        <h1>{fullName(athlete)}</h1>
        {homeOf(athlete) && <HomeFlag athlete={athlete} />}
      </div>
      <p>{[from || "No location yet", age !== null && `${plural(age, "year")} old`].filter(Boolean).join(", ")}</p>
      {athlete.disciplines.length > 0 && <p className="muted">{athlete.disciplines.join(", ")}</p>}
      <div className="people-badges">
        <span className={athlete.status === "active" ? "status tone-ocean" : "status tone-muted"}>{STATUS_LABELS[athlete.status] ?? athlete.status}</span>
        {children}
      </div>
    </div>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2027, i, 1).toLocaleDateString(undefined, { month: "short" }));

// The athlete's season by month, their next event highlighted. The Events section lists them all, so screen readers
// skip the line and get its summary. On a phone the next few events show as a list instead.
export function AthleteSeason({ athleteId }: { athleteId: string }) {
  const races = useAthleteRaces(athleteId);
  if (races.isPending) return <div className="season muted">Loading…</div>;
  const { year, dots, passed } = seasonOf(races.data ?? [], todayIso());
  const next = dots.find((d) => d.next);
  const upcoming = dots.filter((d) => !d.past);
  const unnamed = dots.filter((d) => !d.label).length;
  const away = (day: string) => `Next, ${daysAway(day).replace(/^./, (c) => c.toLowerCase())}`;
  return (
    <div className="season">
      <div className="fact-head">
        <h3>{year} season</h3>
        <span className="muted">{dots.length ? plural(dots.length, "event") : "No events yet"}</span>
      </div>
      {next && <p className="sr-only">{`Next: ${next.name}, ${next.days}`}</p>}
      <div className="season-line" aria-hidden="true">
        <span className="season-passed" style={{ width: `${passed}%` }} />
        {MONTHS.map((m, i) => (
          <span key={m} className="season-month" style={{ left: `${(i / 12) * 100}%` }}>
            {m}
          </span>
        ))}
        {dots.map((d) => (
          <Link
            key={d.id}
            to={`/events/${d.id}`}
            tabIndex={-1}
            className={`season-dot${d.past ? " past" : ""}${d.next ? " next" : ""}${d.label === "left" ? " to-left" : ""}`}
            style={{ left: `${d.at}%` }}
          >
            <span className={d.at > 60 ? "season-tip to-left" : "season-tip"}>
              {d.name}, {d.days}
            </span>
            {d.label && (
              <span className="season-name">
                <strong>{d.name}</strong>
                <span>{d.days.replace(new RegExp(`,? ${year}$`), "")}</span>
                {d.next && <span className="season-next">{away(d.date)}</span>}
              </span>
            )}
          </Link>
        ))}
      </div>
      {unnamed > 0 && <p className="season-hint muted small">Point at a dot to see its name, or see them all under Events.</p>}
      {dots.length > 0 && (
        <ul className="season-list">
          {upcoming.slice(0, 3).map((d) => (
            <li key={d.id}>
              <Link to={`/events/${d.id}`}>{d.name}</Link>
              <span className="muted">{d.days}</span>
              {d.next && <span className="season-next">{away(d.date)}</span>}
            </li>
          ))}
          {upcoming.length > 3 && <li className="muted">And {upcoming.length - 3} more, under Events.</li>}
          {!upcoming.length && <li className="muted">No events left this season.</li>}
        </ul>
      )}
    </div>
  );
}

const Unknown = () => <span className="muted">Not given yet</span>;

// Kit, contact, and clubs and sponsors, side by side. Each Edit opens the same window, at editTo.
export function AthleteFacts({ athlete, editTo }: { athlete: Athlete; editTo: string }) {
  const address = addressLines(athlete);
  const missing = [!athlete.email && "email", !athlete.phone && "phone", !athlete.social_handle && "social handle", !address.length && "delivery address"].filter(Boolean);
  const head = (title: string) => (
    <div className="fact-head">
      <h3>{title}</h3>
      <Link to={editTo} aria-label={`Edit ${title.toLowerCase()}`}>
        Edit
      </Link>
    </div>
  );
  const facts = (rows: [string, ReactNode][]) => (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <div className="record-facts">
      <div>
        {head("Kit")}
        {athlete.jersey_name ? (
          // As it's typed: this is what gets printed.
          <p className="jersey-name" style={{ "--letters": Math.max(athlete.jersey_name.length, 9) } as CSSProperties}>
            {athlete.jersey_name}
          </p>
        ) : (
          <p className="big-day muted">No name yet</p>
        )}
        <p className="muted small jersey-label">Name on jersey</p>
        {facts([
          ["Top size", athlete.top_size || <Unknown />],
          ["Bottom size", athlete.bottom_size ? <span className="pre-line">{athlete.bottom_size}</span> : <Unknown />],
          ["Jersey colors", athlete.jersey_colors || <Unknown />],
        ])}
      </div>
      <div>
        {head("Contact")}
        <div className="contact-lines">
          {athlete.email && (
            <p>
              <a href={`mailto:${athlete.email}`}>{athlete.email}</a>
            </p>
          )}
          {athlete.phone && <Phone contact={athlete} />}
          {athlete.social_handle && <p>{athlete.social_handle}</p>}
          {address.length > 0 && <p className="pre-line address">{address.join("\n")}</p>}
          {missing.length > 0 && <p className="muted small">Not given yet: {missing.join(", ")}</p>}
        </div>
      </div>
      <div>
        {head("Clubs and sponsors")}
        {facts([
          ["Clubs", athlete.clubs.join(", ") || <span className="muted">None</span>],
          ["Sponsors", athlete.sponsors.join(", ") || <span className="muted">None</span>],
          ["Born", athlete.date_of_birth ? formatDay(athlete.date_of_birth) : <Unknown />],
        ])}
      </div>
    </div>
  );
}
