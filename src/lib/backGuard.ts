// Lets a page with unsaved changes catch the browser's Back button. The router listens for it too, and removes the page
// as soon as it hears it, so this listener has to be added first: when the app starts, before the router.
type Guard = (e: PopStateEvent) => void;
let guard: Guard | null = null;

export function watchBack() {
  window.addEventListener("popstate", (e) => guard?.(e), true);
}

export function setBackGuard(next: Guard | null) {
  guard = next;
}
