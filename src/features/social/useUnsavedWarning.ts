import { useCallback, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useConfirm } from "../../components/Confirm";
import { setBackGuard } from "../../lib/backGuard";

const MESSAGE = "Leave without saving?\n\nWhat you changed on this post will be lost.";

// Asks before unsaved changes are lost: closing the tab, following a link in the app, or the browser's Back button.
// Returns a function that lets the next move through, for the form's own Save.
export function useUnsavedWarning(dirty: boolean) {
  const ask = useConfirm();
  const navigate = useNavigate();
  const on = useRef(dirty);
  useEffect(() => {
    on.current = dirty;
  }, [dirty]);

  useEffect(() => {
    const here = window.location.href;
    const state: unknown = window.history.state;
    const go = async (to: string) => {
      if (!(await ask(MESSAGE))) return;
      on.current = false;
      navigate(to);
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (on.current) e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      const link = (e.target as Element).closest?.("a[href]");
      const href = link?.getAttribute("href") ?? "";
      // A link that opens in another tab, or another site, leaves this page as it is.
      if (!on.current || !href.startsWith("#/") || link?.getAttribute("target") === "_blank" || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      void go(href.slice(1));
    };
    // Back or Forward has already changed the address: put it back, then ask.
    const pop = (e: PopStateEvent) => {
      if (!on.current || window.location.href === here) return;
      e.stopImmediatePropagation();
      const to = window.location.hash.slice(1) || "/";
      window.history.pushState(state, "", here);
      void go(to);
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("click", click, true);
    setBackGuard(pop);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("click", click, true);
      setBackGuard(null);
    };
  }, [ask, navigate]);

  return useCallback(() => {
    on.current = false;
  }, []);
}
