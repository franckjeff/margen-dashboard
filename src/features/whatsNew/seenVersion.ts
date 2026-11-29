import { useSyncExternalStore } from "react";
import { APP_VERSION } from "./releases";

// The newest version whose notes this browser has opened, so the menu can mark What's new until they're read.
// Storage can be blocked, so it's optional: without it, nothing is marked.
const KEY = "whats-new-seen";
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return APP_VERSION;
  }
}

export function markVersionSeen() {
  try {
    if (localStorage.getItem(KEY) === APP_VERSION) return;
    localStorage.setItem(KEY, APP_VERSION);
  } catch {
    return;
  }
  listeners.forEach((listener) => listener());
}

// Whether the newest version's notes haven't been opened in this browser yet.
export function useUnseenVersion() {
  const seen = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
  );
  return seen !== APP_VERSION;
}
