import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import logo from "../assets/margen-customs-logo.png";
import mark from "../assets/margen-mark.svg";
import { useSignedIn } from "../auth/AuthProvider";
import { hasMenuCount as countable, useMenuCount, useProfile } from "../data/queries";
import { GROUP_HEADLINE_PAGE, MENU_FOOTER_GROUP, PAGES, visiblePages, type Page } from "../lib/constants";
import { ACCESS_LEVEL_LABELS, accessLevelOf } from "../lib/roles";
import { supabase } from "../lib/supabase";
import { useTheme } from "../lib/theme";
import { APP_VERSION, RELEASES, notesFor } from "../features/whatsNew/releases";
import { useRememberPage } from "../features/bugs/lastPage";
import { ReportBug } from "../features/bugs/ReportBug";
import { openMyTasks } from "../features/tasks/tasks";
import { usePresence } from "../lib/presence";
import { MessageBar } from "../features/users/userMessages";
import { audienceOf } from "../features/guide/guideText";
import { useUnseenVersion } from "../features/whatsNew/seenVersion";
import { ErrorBoundary } from "./ErrorBoundary";
import { LoadingRows } from "./ui";
import { MenuPageContext } from "./menuPage";
import { BurgerIcon, ChevronIcon, MenuIcon, MoonIcon, SunIcon } from "./icons";
import { TopSearch } from "../features/search/TopSearch";
import { NoticeBar, useNoticeNavigation } from "./Notice";

// The MARGEN Customs logo, from the brand's green files, drawn in the app's ocean blue: its shape is the file's, its
// colour the page's (the lighter blue on the black menu, the deeper one on light pages).
const shapeOf = (file: string) => ({ WebkitMaskImage: `url("${file}")`, maskImage: `url("${file}")` });
export const Logo = () => <span role="img" aria-label="MARGEN Customs" className="logo" style={shapeOf(logo)} />;

type MenuEntry = Page | { group: string; pages: Page[] };

// Marks What's new in the menu until this browser has opened the newest version's notes, when they say something
// to this kind of user.
function NewMarker() {
  const { role } = useSignedIn();
  const unseen = useUnseenVersion();
  const audience = audienceOf(role);
  if (!unseen || !audience || notesFor(RELEASES[0], audience).length === 0) return null;
  return <span className="new-marker">New</span>;
}

// How many records a menu item's page lists, beside it. Nothing shows until it has loaded.
// Only the order pages show a count in the menu, and the Social calendar when posts need this user's attention.
const hasMenuCount = (name: Page["name"]) => name === "social" || (countable(name) && PAGES.some((p) => p.name === name && p.group === "Orders"));

function MenuCount({ page }: { page: Page }) {
  const { role, userId } = useSignedIn();
  const count = useMenuCount(page.name, role, userId);
  if (count.data === undefined || (page.name === "social" && !count.data)) return null;
  return <span className="tab-count">({count.data})</span>;
}

// Whether the menu is folded away, remembered in this browser. Storage can be blocked, so it's optional.
const MENU_KEY = "menu-collapsed";
function useMenuCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(MENU_KEY) === "1";
    } catch {
      return false;
    }
  });
  const set = (next: boolean) => {
    setCollapsed(next);
    try {
      if (next) localStorage.setItem(MENU_KEY, "1");
      else localStorage.removeItem(MENU_KEY);
    } catch {
      // Not remembered; it still works for this visit.
    }
  };
  return [collapsed, set] as const;
}

export function Layout() {
  const { email, role, userId, athleteId } = useSignedIn();
  // Admin Automation and Marketing Automation accounts are named as such under Account.
  const automation = useProfile(userId).data?.automation ?? false;
  const { pathname } = useLocation();
  const { theme, toggle } = useTheme();
  // The one menu group open: undefined follows the current page (its group opens), null is none. Opening a group
  // closes the others, and moving to another page goes back to following it.
  const [openGroup, setOpenGroup] = useState<string | null | undefined>(undefined);
  const [groupFor, setGroupFor] = useState(pathname);
  if (groupFor !== pathname) {
    setGroupFor(pathname);
    setOpenGroup(undefined);
  }
  const [menuCollapsed, setMenuCollapsed] = useMenuCollapsed();
  // On phones the menu is closed behind a Menu button, and closes again once a page is picked.
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  // Bugs & suggestions opens its form over the page, so what they were typing there isn't lost. Null while it's closed.
  const [reporting, setReporting] = useState<"bug" | "feature" | null>(null);
  // The menu item a page claims (see useMenuPage), or else the one its address starts with.
  const [menuPage, setMenuPage] = useState<string | null>(null);
  const page = menuPage ?? pathname.split("/")[1];
  useRememberPage();
  usePresence();

  useNoticeNavigation();
  useEffect(() => {
    // In braces: newer browsers return a promise from scrollTo, which an effect mustn't return.
    window.scrollTo(0, 0);
  }, [pathname]);

  // Gather consecutive pages of the same group under one heading. Help sits apart, beside the signed-in user.
  const pages = visiblePages(role, athleteId).filter((p) => p.inMenu !== false && !p.notInMenuFor?.includes(role));
  const helpPages = pages.filter((p) => p.group === MENU_FOOTER_GROUP);
  const grouped: MenuEntry[] = [];
  for (const p of pages) {
    if (p.group === MENU_FOOTER_GROUP) continue;
    const last = grouped[grouped.length - 1];
    if (p.group && last && "pages" in last && last.group === p.group) last.pages.push(p);
    else grouped.push(p.group ? { group: p.group, pages: [p] } : p);
  }
  // A group this role sees only one page of is just that page: no heading to open for one link.
  const entries = grouped.map((e) => ("pages" in e && e.pages.length === 1 ? e.pages[0] : e));

  // Top-level entries have an icon in front; the pages inside a group don't. A folded menu shows only the icons,
  // so their names come up on hover.
  const tab = (p: Page, topLevel = false) => (
    <NavLink
      key={p.name}
      to={`/${p.name}`}
      title={menuCollapsed && topLevel ? p.label : undefined}
      className={({ isActive }) => `tab${(menuPage ? p.name === menuPage : isActive) ? " active" : ""}`}
      aria-current={menuPage && p.name !== menuPage ? "false" : "page"}
      onClick={p.name === "tasks" ? openMyTasks : undefined}
    >
      {topLevel && <MenuIcon name={p.name} />}
      <span className="tab-label">{p.label}</span>
      {hasMenuCount(p.name) && <MenuCount page={p} />}
      {p.name === "whats-new" && <NewMarker />}
    </NavLink>
  );

  const themeLabel = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <div className={`app-shell${menuCollapsed ? " menu-collapsed" : ""}`}>
      {/* Double-clicking the menu's background (not a link or button) folds it to a thin strip. */}
      <aside
        className={`sidebar${menuCollapsed ? " collapsed" : ""}${phoneMenuOpen ? " phone-menu-open" : ""}`}
        onDoubleClick={(e) => {
          if (menuCollapsed || (e.target as HTMLElement).closest("a, button, input, select, textarea")) return;
          if (!window.matchMedia("(min-width: 861px)").matches) return;
          window.getSelection()?.removeAllRanges();
          setMenuCollapsed(true);
        }}
      >
        <button
          type="button"
          className="menu-expand"
          onClick={() => setMenuCollapsed(false)}
          aria-label="Show the menu"
          title="Show the menu"
        >
          <ChevronIcon />
        </button>
        <Link to={`/${pages[0].name}`} className="brand" aria-label="MARGEN Dashboard home">
          <Logo />
          {/* The folded menu keeps only the logo's three green strokes. */}
          <span role="img" aria-label="MARGEN" className="logo-mark" style={shapeOf(mark)} />
        </Link>
        <button
          type="button"
          className="phone-menu-toggle"
          aria-expanded={phoneMenuOpen}
          aria-controls="main-menu"
          onClick={() => setPhoneMenuOpen((open) => !open)}
        >
          <BurgerIcon open={phoneMenuOpen} />
          Menu
        </button>
        <nav
          className="tabs"
          id="main-menu"
          aria-label="Main menu"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) setPhoneMenuOpen(false);
          }}
        >
          {entries.map((entry) => {
            if (!("pages" in entry)) return tab(entry, true);
            // Only one group is open: the current page's, or the one the user opened.
            const holdsPage = entry.pages.some((p) => p.name === page);
            const open = openGroup === undefined ? holdsPage : openGroup === entry.group;
            const id = `menu-${entry.group.toLowerCase().replace(/\s+/g, "-")}`;
            const headline = entry.pages.find((p) => p.name === GROUP_HEADLINE_PAGE[entry.group] && hasMenuCount(p.name));
            return (
              <div key={entry.group} className={`tab-group${open ? " open" : ""}`}>
                <button
                  type="button"
                  className={`tab-group-label${holdsPage ? " active" : ""}`}
                  aria-expanded={open}
                  aria-controls={id}
                  title={menuCollapsed ? entry.group : undefined}
                  onClick={() => {
                    // In a folded menu the group's pages can't show, so the menu opens with the group open.
                    if (menuCollapsed) {
                      setMenuCollapsed(false);
                      setOpenGroup(entry.group);
                    } else setOpenGroup(open ? null : entry.group);
                  }}
                >
                  <span className="tab-group-name">
                    <MenuIcon name={entry.group} />
                    <span className="tab-label">{entry.group}</span>
                    {/* While the group is closed, the count of the page that most needs attention shows on it. */}
                    {!open && headline && <MenuCount page={headline} />}
                    {/* While the group is closed, its "New" shows on the group instead. */}
                    {!open && entry.pages.some((p) => p.name === "whats-new") && <NewMarker />}
                  </span>
                  <ChevronIcon />
                </button>
                <div className="tab-group-pages" id={id}>
                  {entry.pages.map((p) => tab(p))}
                </div>
              </div>
            );
          })}
          {/* The version: the menu's last line, aligned with the pages above it but not a link. */}
          <div className="tab menu-version">
            <span className="tab-label">Version {APP_VERSION}</span>
          </div>
        </nav>
        {/* Help: the User guide, What's new and Bug reports, out of the menu, just above the signed-in user. */}
        {helpPages.length > 0 && (
          <nav
            className="help-links"
            aria-label="Help"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) setPhoneMenuOpen(false);
            }}
          >
            <span className="footer-heading" aria-hidden="true">
              Help
            </span>
            {helpPages.map((p) => (
              <NavLink
                key={p.name}
                to={`/${p.name}`}
                className={({ isActive }) => (isActive ? "active" : undefined)}
                onClick={(e) => {
                  // On the reports' own pages it goes to the list; Ctrl or Cmd click still opens the list in a new tab.
                  if (p.name !== "bugs" || page === "bugs" || e.ctrlKey || e.metaKey || e.shiftKey) return;
                  e.preventDefault();
                  setReporting("bug");
                }}
              >
                {p.label}
                {hasMenuCount(p.name) && <MenuCount page={p} />}
                {p.name === "whats-new" && <NewMarker />}
              </NavLink>
            ))}
          </nav>
        )}
        {/* The signed-in user: what they are and light or dark mode on one line, then who, then the account links. */}
        <div
          className="user"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) setPhoneMenuOpen(false);
          }}
        >
          <div className="footer-heading">
            <span className="footer-label">Account</span>
            <span className="role">{ACCESS_LEVEL_LABELS[accessLevelOf({ role, automation })]}</span>
            <button type="button" className="icon-btn theme-toggle" onClick={toggle} aria-label={themeLabel} title={themeLabel}>
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
          <span className="user-email" title={email}>
            {email}
          </span>
          <div className="user-links">
            <Link to="/account">Change password</Link>
            <button type="button" className="link-button" onClick={() => supabase.auth.signOut()}>
              Sign out
            </button>
          </div>
        </div>
      </aside>
      {reporting && (
        <ReportBug kind={reporting} onKind={setReporting} onClose={() => setReporting(null)} onSent={() => setReporting(null)} />
      )}
      <main className="page">
        <TopSearch />
        <MessageBar />
        <NoticeBar />
        {/* Shown while a page's code downloads the first time it's opened. */}
        {/* Moving to another page clears the crash message. */}
        <ErrorBoundary resetOn={pathname}>
          {/* A boundary per page, so moving to a page whose code is still downloading shows Loading instead of
              leaving the previous page on screen under the new address. */}
          <Suspense key={pathname.split("/")[1]} fallback={<LoadingRows />}>
            <MenuPageContext.Provider value={setMenuPage}>
              <Outlet />
            </MenuPageContext.Provider>
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
