import { useState, type ReactNode } from "react";

// A Dashboard section: its title above a card of rows.
export function DashSection({ title, side, className, children }: { title: ReactNode; side?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`dash-section${className ? ` ${className}` : ""}`}>
      <div className="dash-head">
        <h2>{title}</h2>
        {side}
      </div>
      <div className="card">{children}</div>
    </section>
  );
}

// Rows under a small heading with their number: the first few, then a button for the rest.
export function Group<T>({ title, items, first, noun, row, foot }: { title: string; items: T[]; first: number; noun: string; row: (item: T) => ReactNode; foot?: ReactNode }) {
  const [all, setAll] = useState(false);
  const left = items.length - first;
  return (
    <div className="dash-group">
      <h3>
        {title} <span className="muted">{items.length}</span>
      </h3>
      <ul>{(all ? items : items.slice(0, first)).map(row)}</ul>
      {!all && left > 0 && (
        <button type="button" className="link-button dash-more" onClick={() => setAll(true)}>
          {left} more {left === 1 ? noun : `${noun}s`}
        </button>
      )}
      {foot && <p className="dash-foot">{foot}</p>}
    </div>
  );
}
