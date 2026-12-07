import { failing, type Check } from "../lib/checks";
import { plural } from "../lib/format";

// The warning sign before a record in a list when it's missing something. Red when something needed is missing,
// amber when it's only worth adding. Hovering it lists what's missing. Nothing when nothing is.
export function WarningSign({ missing, testId }: { missing: Check[]; testId?: string }) {
  if (!missing.length) return null;
  const text = missing.map((c) => c.missing).join("\n");
  return (
    <span className={`warning-sign${missing.some((c) => c.needed) ? " needed" : ""}`} title={text} data-testid={testId}>
      <span aria-hidden="true">!</span>
      <span className="sr-only">Missing information: {text}</span>
    </span>
  );
}

// What a record is missing, one per line, with where to fix it. Only what needs attention: what's there isn't
// listed. A red cross when it's needed (it blocks), an amber "!" when it's only worth adding.
export function CheckList({ checks }: { checks: Check[] }) {
  const missing = failing(checks);
  if (!missing.length) return null;
  return (
    <ul className="readiness-checks">
      {missing.map((c) => (
        <li key={c.label} className={c.needed ? "needed" : "worth"}>
          <span aria-hidden="true">{c.needed ? "✕" : "!"}</span>
          <span>
            <span className="strong">{c.label}</span>
            <span className="readiness-missing"> · {c.missing}</span>
            <span className="sr-only">{c.needed ? " (needed)" : " (worth adding)"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// What a record (an organization, a factory) is missing, at the top of its page, shown like an order's "Ready to
// accept?" checklist. Nothing when it has it all.
export function MissingInformation({ checks }: { checks: Check[] }) {
  const missing = failing(checks);
  if (!missing.length) return null;
  const needed = missing.filter((c) => c.needed);
  return (
    <section className="card readiness not-ready" aria-label="Missing information">
      <div className="readiness-head">
        <span className="readiness-icon" aria-hidden="true">
          !
        </span>
        <div className="readiness-title">
          <strong>Missing information</strong>
          <span className="muted small">{needed.length ? `Missing ${plural(needed.length, "thing")} it needs.` : "A few details are still worth adding."}</span>
        </div>
      </div>
      <CheckList checks={checks} />
    </section>
  );
}
