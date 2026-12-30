import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useNoticeIfAny } from "./Notice";

// A window over the page, for a short task like adding a user. Built on the browser's <dialog>, which keeps
// keyboard focus inside and closes on Esc. Clicking on × closes it too, and so does clicking outside it, until something
// is typed or chosen in it: a stray click then never loses it. Shown while mounted.
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const touched = useRef(false);
  const touch = () => {
    touched.current = true;
  };
  // A message given while the window is open (e.g. "An address needs its phone") would sit on the page behind it,
  // hidden: show it at the top of the window too. One already showing when the window opened stays on the page.
  const notices = useNoticeIfAny();
  const [before] = useState(() => notices?.notice ?? null);
  const notice = notices?.notice && notices.notice !== before ? notices.notice : null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // Test environments without showModal just show it in place.
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    // A button marked autofocus (data-autofocus) gets the focus, rather than the first one (×).
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      // Esc: let the parent unmount it, rather than the browser closing it behind React's back.
      // Closing a file chooser without choosing sends the same event from its input: that isn't about the window.
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onInput={touch}
      onChange={touch}
      onPaste={touch}
      // A click on the dark area around the window lands on the <dialog> itself, but so does one on its scroll bar.
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget || touched.current) return;
        const box = event.currentTarget.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX < box.right && event.clientY >= box.top && event.clientY < box.bottom;
        if (!inside) onClose();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="ghost dialog-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        {notice && (
          <div className={`notice ${notice.type}`} role="alert">
            <span>{notice.text}</span>
            <button type="button" className="icon-btn" onClick={notices?.clear} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}
        {children}
      </div>
    </dialog>
  );
}
