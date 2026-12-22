import type { ReactNode } from "react";

export const SunIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const MoonIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  </svg>
);

// The phone menu's open (three lines) and close (cross) button.
export const BurgerIcon = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} />
  </svg>
);

export const ChevronIcon = () => (
  <svg className="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

// The icons in front of the main menu's top-level entries, by page name or group name. Outline icons that
// take the menu's text color.
const MENU_ICON_PATHS: Record<string, ReactNode> = {
  dashboard: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  Orders: <path d="M21 7.5l-9-4.5-9 4.5 9 4.5 9-4.5zM3 7.5v9l9 4.5 9-4.5v-9M12 12v9" />,
  leads: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="0.8" />
    </>
  ),
  contacts: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.6a6 6 0 0 1 3.5 5.4" />
    </>
  ),
  athletes: (
    <>
      <circle cx="12" cy="15" r="5.5" />
      <path d="M8.5 10.7L5 3h5l2 4.5L14 3h5l-3.5 7.7" />
    </>
  ),
  // A finish flag, for races.
  events: (
    <>
      <path d="M5 21V3.5" />
      <path d="M5 4h13l-2.5 4.5L18 13H5" />
    </>
  ),
  // A phone handset.
  calls: (
    <path d="M8.6 3.5H5.8A2.3 2.3 0 0 0 3.5 5.9 15.6 15.6 0 0 0 18.1 20.5a2.3 2.3 0 0 0 2.4-2.3v-2.8l-4.2-1.7-2.1 2.1a11 11 0 0 1-5.9-5.9l2.1-2.1z" />
  ),
  tasks: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8 12.3l2.8 2.8L16.2 9.5" />
    </>
  ),
  availability: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="1.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4" />
    </>
  ),
  reports: <path d="M4 20.5h16M7 17v-5M12 17V6M17 17V9" />,
  Settings: (
    <>
      <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
      <circle cx="15" cy="6" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  // Buildings: factories and what they make.
  Production: <path d="M3 21h18M5 21V8l6-4v17M11 21V10h8v11M14 13.5h2M14 17h2M7.5 10.5h1M7.5 14h1M7.5 17.5h1" />,
  "whats-new": <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" />,
  guide: <path d="M4 19.5V5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2zM6 21h14v-3M8 7.5h8M8 11h5" />,
  // A bug.
  bugs: (
    <>
      <rect x="7.5" y="7.5" width="9" height="12" rx="4.5" />
      <path d="M9.5 7.5a2.5 2.5 0 0 1 5 0M12 11v8.5M7.5 12H4M20 12h-3.5M7.5 16.5l-3 2M16.5 16.5l3 2M7.8 9.5 5 7M16.2 9.5 19 7" />
    </>
  ),
};
MENU_ICON_PATHS["my-organization"] = MENU_ICON_PATHS.contacts;
MENU_ICON_PATHS["my-factory"] = MENU_ICON_PATHS.Production;
MENU_ICON_PATHS["My work"] = MENU_ICON_PATHS.tasks;
MENU_ICON_PATHS.Clients = MENU_ICON_PATHS.contacts;
// A megaphone.
MENU_ICON_PATHS.Marketing = <path d="M4 10v4h3l7 4.5v-13L7 10H4zM17.5 9a4 4 0 0 1 0 6M7.5 14l1.2 5.5h2.6L10 14.6" />;
MENU_ICON_PATHS["my-athlete"] = MENU_ICON_PATHS.athletes;

// Nothing for a name without an icon.
export const MenuIcon = ({ name }: { name: string }) =>
  MENU_ICON_PATHS[name] ? (
    <svg className="menu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {MENU_ICON_PATHS[name]}
    </svg>
  ) : null;

// A padlock: something only admins see (an Admins only project).
export const LockIcon = ({ label }: { label: string }) => (
  <svg className="lock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={label}>
    <title>{label}</title>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </svg>
);

export const PersonIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="12" cy="7.5" r="4.5" />
    <path d="M3.5 21a8.5 8.5 0 0 1 17 0z" />
  </svg>
);

export const CheckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 12.5l5.5 5.5L20 6.5" />
  </svg>
);
