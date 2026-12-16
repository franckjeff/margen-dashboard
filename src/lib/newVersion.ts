// After a new version of the app goes live, a tab still running the old one asks for page files that no longer exist
// (the site answers with its home page instead, so browsers say "not a valid JavaScript MIME type" or "Failed to fetch
// dynamically imported module"). The crash screen (ErrorBoundary) then reloads to get the new version. It's done once:
// if the page still fails within a minute, the crash screen shows instead, so a real problem never reloads in a loop.

const OUTDATED = /dynamically imported module|Importing a module script failed|Loading chunk|valid JavaScript MIME type/i;
const RELOADED_AT = "margen:reloaded-for-new-version";
const WAIT_MS = 60_000;

export const isOutdatedBuild = (message: string) => OUTDATED.test(message);

// Right after a release, Cloudflare can still hand out the old start page for a moment, so a plain reload may land on
// the old version again. Loading the address with a new ?fresh=… asks for the start page afresh; the app takes the
// ?fresh=… back off the address as it starts (dropFreshMark).
const FRESH = "fresh";
export function freshReload(location: Location = window.location) {
  const search = new URLSearchParams(location.search);
  search.set(FRESH, String(Date.now()));
  location.replace(`${location.pathname}?${search}${location.hash}`);
}

export function dropFreshMark(location: Location = window.location, history: History = window.history) {
  const search = new URLSearchParams(location.search);
  if (!search.has(FRESH)) return;
  search.delete(FRESH);
  const rest = search.toString();
  history.replaceState(history.state, "", `${location.pathname}${rest ? `?${rest}` : ""}${location.hash}`);
}

// Reloads the page, unless it was already reloaded for this a minute ago. Says whether it reloads.
export function reloadForNewVersion(storage: Storage = sessionStorage, reload: () => void = () => freshReload()): boolean {
  const last = Number(storage.getItem(RELOADED_AT) ?? 0);
  if (Date.now() - last < WAIT_MS) return false;
  storage.setItem(RELOADED_AT, String(Date.now()));
  reload();
  return true;
}
