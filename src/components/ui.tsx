import type { UseQueryResult } from "@tanstack/react-query";
import { useEffect, type InputHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router";
import { LEAD_STATUSES, ORDER_STATUSES, ORDER_TONES, PRODUCTION_STATUSES } from "../lib/constants";
import { statusColorKey, useStatusColors } from "../data/queries";
import { textOn } from "../lib/colors";
import { EMAIL_PATTERN, EMAIL_PROBLEM, MAX_EMAIL } from "../lib/email";
import { formatDateTime } from "../lib/format";
import { messageOf } from "../lib/supabase";

// Every field where an email address is typed. The form won't send until it's a full address
// (lib/email.ts), and says so in plain words. Empty is fine unless the field is required.
export function EmailInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "pattern">) {
  return (
    <input
      maxLength={MAX_EMAIL}
      {...props}
      type="email"
      pattern={EMAIL_PATTERN}
      onInvalid={(event) => {
        const input = event.currentTarget;
        input.setCustomValidity(input.validity.valueMissing ? "" : EMAIL_PROBLEM);
        props.onInvalid?.(event);
      }}
      onInput={(event) => {
        event.currentTarget.setCustomValidity("");
        props.onInput?.(event);
      }}
    />
  );
}

export const Dash = () => <span className="muted">—</span>;

// Text, or a dash when it's empty.
export const OrDash = ({ children }: { children?: string | null }) => (children ? <>{children}</> : <Dash />);

export const Count = ({ n }: { n: number }) => <span className="count">{n}</span>;

// What to show while queries load: the first error, "Loading…", or null once all have data.
export function loadingState(queries: Pick<UseQueryResult, "isError" | "isPending" | "error">[]): ReactNode {
  const failed = queries.find((q) => q.isError);
  if (failed) return <p className="notice error">Couldn't load data: {messageOf(failed.error)}</p>;
  if (queries.some((q) => q.isPending)) return <LoadingRows />;
  return null;
}

// Grey placeholder lines while a page or list loads; screen readers hear "Loading…".
export function LoadingRows() {
  return (
    <div className="loading-rows" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="loading-row" aria-hidden="true" />
      ))}
    </div>
  );
}

// Renders children once every query has its data.
export function QueryGate({ queries, children }: { queries: UseQueryResult[]; children: () => ReactNode }) {
  return loadingState(queries) ?? <>{children()}</>;
}

export const BackLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="back">
    ← {children}
  </Link>
);

// A record page whose record isn't there (wrong link, or deleted).
export function Missing({ back, backLabel, what }: { back: string; backLabel: string; what: string }) {
  return (
    <>
      <BackLink to={back}>{backLabel}</BackLink>
      <section className="card">
        <p className="empty">This {what} doesn't exist or was deleted.</p>
      </section>
    </>
  );
}

export function PanelHead({ title, close }: { title: string; close: string }) {
  return (
    <div className="panel-head">
      <h2>{title}</h2>
      <Link to={close} className="icon-btn" aria-label="Close">
        ×
      </Link>
    </div>
  );
}

// What a form's main button says while it works: "Adding…" for Add, "Sending…" for Send, else "Saving…".
export const busyLabel = (label: string) => (/^Add\b/.test(label) ? "Adding…" : /^Send\b/.test(label) ? "Sending…" : "Saving…");

// A form's buttons, the same everywhere: the main one first ("Add …" for something new, "Save changes" when editing),
// then Cancel: a link back, or a function that closes a dialog. While the form works, the main button says so and
// can't be clicked again.
export function FormButtons({ label, cancel, busy, disabled = false }: { label: string; cancel: string | (() => void); busy: boolean; disabled?: boolean }) {
  return (
    <div className="form-actions">
      <button type="submit" className="primary" disabled={busy || disabled}>
        {busy ? busyLabel(label) : label}
      </button>
      {typeof cancel === "string" ? (
        <Link to={cancel} className="button">
          Cancel
        </Link>
      ) : (
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

// Label for a field the form doesn't require.
// A field that must be filled in: its label with a *. A form with one says "* Needed." above its buttons (styles.css).
export const Needed = ({ children }: { children: ReactNode }) => (
  <span>
    {children} <span className="muted needed-star" aria-hidden="true" />
  </span>
);

export const Optional = ({ children }: { children: ReactNode }) => (
  <span>
    {children} <span className="muted">(optional)</span>
  </span>
);

// <option>s for a { value: label } map; emptyLabel adds a first option with an empty value.
export function Options({ labels, emptyLabel }: { labels: Record<string, string>; emptyLabel?: string }) {
  return (
    <>
      {emptyLabel !== undefined && <option value="">{emptyLabel}</option>}
      {Object.entries(labels).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </>
  );
}

// The Status menu at the top of a record page, right after its next-step button, in the same place on every record:
// for any change other than the usual next step. It saves as soon as a choice is picked.
export function StatusSelect({
  label = "Status",
  name,
  value,
  labels,
  emptyLabel,
  disabled,
  onChange,
}: {
  label?: string;
  name: string;
  value: string;
  labels: Record<string, string>;
  emptyLabel?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="inline-select">
      {label}
      <select aria-label={name} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <Options labels={labels} emptyLabel={emptyLabel} />
      </select>
    </label>
  );
}

// A line's Size list: only the sizes given (its item's style's), in their order. A style with one size (One Size) has
// no list: that size is filled in and shown as text. A size the list no longer has is cleared.
export function SizeSelect({
  sizes,
  value,
  onChange,
  name = "size",
  required,
}: {
  sizes: string[];
  value: string;
  onChange: (size: string) => void;
  name?: string;
  required?: boolean;
}) {
  const only = sizes.length === 1 ? sizes[0] : null;
  const wanted = only ?? (value && !sizes.includes(value) ? "" : value);
  useEffect(() => {
    if (wanted !== value) onChange(wanted);
  }, [wanted, value, onChange]);
  if (only)
    return (
      <span className="size-fixed" aria-label="Size">
        <input type="hidden" name={name} value={only} />
        {only}
      </span>
    );
  return (
    <select name={name} aria-label="Size" required={required} value={wanted} onChange={(e) => onChange(e.target.value)}>
      <option value="">Size</option>
      {sizes.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  );
}

export const LeadBadge = ({ status }: { status: string }) => (
  <span className={`status status-${status}`}>{LEAD_STATUSES[status]}</span>
);

// The color an admin chose for a status on the Status colors page, as a style, or none to keep the built-in one.
function useStatusStyle(kind: "order" | "production", status: string) {
  const background = useStatusColors().data?.[statusColorKey(kind, status)];
  return background ? { backgroundColor: background, color: textOn(background) } : undefined;
}

export function OrderBadge({ status }: { status: string }) {
  const style = useStatusStyle("order", status);
  return (
    <span className={`status tone-${ORDER_TONES[status]}`} style={style}>
      {ORDER_STATUSES[status]}
    </span>
  );
}

// An empty production status means the factory hasn't started.
export function ProductionBadge({ status }: { status: string | null }) {
  const style = useStatusStyle("production", status ?? "");
  return status ? (
    <span className={`status tone-${status === "shipped" ? "success" : "accent"}`} style={style}>
      {PRODUCTION_STATUSES[status]}
    </span>
  ) : (
    <span className="muted small">Not started</span>
  );
}

export const DateTime = ({ value }: { value: string }) => <time dateTime={value}>{formatDateTime(value)}</time>;
