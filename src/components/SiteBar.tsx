import { useEffect, useState } from "react";
import { ROLE_LABELS, type Role } from "../lib/roles";
import { supabase } from "../lib/supabase";
import { forgetViewAs, readViewAs, type ViewAs } from "../lib/viewAs";

// The slim bar across the top of every page, signed in or not: a way back to marinegeneration.com. It opens in a new
// tab, so nothing open in the Dashboard is lost. In a View as tab it says whose view it is instead, with Stop.
export function SiteBar() {
  const view = readViewAs();
  if (view) return <ViewAsBar view={view} />;
  return (
    <div className="site-bar">
      <a href="https://marinegeneration.com" target="_blank" rel="noreferrer">
        ← marinegeneration.com
      </a>
    </div>
  );
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function ViewAsBar({ view }: { view: ViewAs }) {
  const [ended, setEnded] = useState(false);
  const [stopping, setStopping] = useState(false);

  const end = async () => {
    setStopping(true);
    await supabase.functions.invoke("view-as", { body: { action: "stop" } }).catch(() => null);
    await supabase.auth.signOut({ scope: "local" }).catch(() => null);
    forgetViewAs();
    setEnded(true);
    window.close();
  };

  // The view ends by itself when its time is up.
  useEffect(() => {
    const left = new Date(view.expiresAt).getTime() - Date.now();
    const timer = window.setTimeout(() => void end(), Math.max(left, 0));
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.expiresAt]);

  if (ended)
    return (
      <div className="view-as-ended" role="status">
        <p>
          <strong>View as {view.name} has ended.</strong> You can close this tab.
        </p>
      </div>
    );
  return (
    <div className="site-bar view-as-bar" role="status">
      <span>
        Viewing as {view.name} ({ROLE_LABELS[view.role as Role] ?? view.role}), read only, until {timeOf(view.expiresAt)}
      </span>
      <button type="button" className="small" disabled={stopping} onClick={() => void end()}>
        Stop
      </button>
    </div>
  );
}
