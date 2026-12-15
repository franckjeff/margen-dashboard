import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

// One choice in a SearchSelect: what's saved, what's shown, and an optional detail to tell similar names apart.
export type SearchOption = { value: string; label: string; hint?: string };

// Lower case, without accents, so "montreal" finds "Montréal".
const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// The options matching every word typed, in the label or the hint; names starting with the text come first.
export function matchOptions(
  options: SearchOption[],
  text: string,
): SearchOption[] {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (!words.length) return options;
  const found = options.filter((o) => {
    const hay = fold(`${o.label} ${o.hint ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
  const start = fold(text.trim());
  return [
    ...found.filter((o) => fold(o.label).startsWith(start)),
    ...found.filter((o) => !fold(o.label).startsWith(start)),
  ];
}

// At most this many show at once: typing narrows the rest.
const SHOWN = 50;

// A drop-down you can type in to find a choice, for long lists such as organizations. The chosen value goes in a
// hidden field named `name`, so the form reads it like a select's. `emptyLabel` is the first choice, for none.
// It isn't wrapped in a <label>: a click in the list would bounce focus back to the box and reopen it.
export function SearchSelect({
  name,
  options,
  defaultValue = "",
  emptyLabel,
  disabled,
  label,
  onChange,
}: {
  name: string;
  options: SearchOption[];
  defaultValue?: string;
  emptyLabel: string;
  disabled?: boolean;
  label: ReactNode;
  // Told each time a choice is made, for forms that change with it.
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(defaultValue);
  const [text, setText] = useState<string | null>(null); // what's typed, while searching
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  // Once open, the whole list is brought into view (in a window, it opens in place below the box).
  useEffect(() => {
    if (open) listRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open]);

  const chosen = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const found = matchOptions(options, text ?? "");
    // "None" is offered only when nothing is typed, so Enter picks the first match.
    return [...(text ? [] : [{ value: "", label: emptyLabel }]), ...found];
  }, [options, text, emptyLabel]);
  const visible = shown.slice(0, SHOWN);

  const close = () => {
    setOpen(false);
    setText(null);
  };
  const pick = (o: SearchOption) => {
    setValue(o.value);
    onChange?.(o.value);
    close();
  };
  const move = (by: number) => {
    const next = Math.max(0, Math.min(visible.length - 1, active + by));
    setActive(next);
    listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="search-select-field">
      <label htmlFor={`${listId}-box`}>{label}</label>
      <div className="search-select">
        <input type="hidden" name={name} value={value} />
        <input
          id={`${listId}-box`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && visible[active] ? `${listId}-${active}` : undefined
          }
          autoComplete="off"
          disabled={disabled}
          placeholder={chosen ? chosen.label : `${emptyLabel} · type to search`}
          value={text ?? (chosen?.label || "")}
          onFocus={(e) => {
            e.currentTarget.select();
            setActive(0);
            setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          // A click in the list lands before this (mousedown is held off below), so leaving only closes it.
          onBlur={close}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              if (!open) setOpen(true);
              else move(1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              move(-1);
            } else if (e.key === "Enter" && open) {
              // Picks the highlighted choice instead of sending the form.
              e.preventDefault();
              if (visible[active]) pick(visible[active]);
            } else if (e.key === "Escape" && open) {
              e.preventDefault();
              e.stopPropagation(); // keeps the window open
              close();
            }
          }}
        />
        <span className="search-select-arrow" aria-hidden="true" />
        {open && (
          <ul
            className="search-select-list"
            id={listId}
            role="listbox"
            ref={listRef}
            onMouseDown={(e) => e.preventDefault()}
          >
            {visible.length === 0 && (
              <li className="muted small search-select-none">
                No match for "{text}".
              </li>
            )}
            {visible.map((o, n) => (
              <li
                key={o.value || "none"}
                id={`${listId}-${n}`}
                role="option"
                aria-selected={o.value === value}
                className={`${n === active ? "active" : ""}${o.value ? "" : " muted"}`}
                onMouseEnter={() => setActive(n)}
                onClick={() => pick(o)}
              >
                <span>{o.label}</span>
                {o.hint && <span className="muted small">{o.hint}</span>}
              </li>
            ))}
            {shown.length > SHOWN && (
              <li className="muted small search-select-none">
                {shown.length - SHOWN} more: type to narrow the list.
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

// Organizations as choices, with their state and country to tell clubs of the same name apart.
export const organizationOptions = (
  orgs:
    | {
        id: string;
        name: string;
        state?: string | null;
        country?: string | null;
      }[]
    | undefined,
): SearchOption[] =>
  (orgs ?? []).map((o) => ({
    value: o.id,
    label: o.name,
    hint: [o.state, o.country].filter(Boolean).join(", ") || undefined,
  }));
