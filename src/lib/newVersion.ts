// After a new version of the app goes live, a tab still running the old one asks for page files that no longer exist
// (the site answers with its home page instead, so browsers say "not a valid JavaScript MIME type" or "Failed to fetch
// dynamically imported module"). The crash screen (ErrorBoundary) then reloads to get the new version. It's done once:
// if the page still fails within a minute, the crash screen shows instead, so a real problem never reloads in a loop.

const OUTDATED = /dynamically imported module|Importing a module script failed|Loading chunk|valid JavaScript MIME type/i;
const RELOADED_AT = "margen:reloaded-for-new-version";
const WAIT_MS = 60_000;

export const isOutdatedBuild = (message: string) => OUTDATED.test(message);

// Reloads the page, unless it was already reloaded for this a minute ago. Says whether it reloads.
export function reloadForNewVersion(storage: Storage = sessionStorage, reload: () => void = () => window.location.reload()): boolean {
  const last = Number(storage.getItem(RELOADED_AT) ?? 0);
  if (Date.now() - last < WAIT_MS) return false;
  storage.setItem(RELOADED_AT, String(Date.now()));
  reload();
  return true;
}
