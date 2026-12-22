import { useCallback, useSyncExternalStore } from "react";

// Screen choices that should survive moving between pages (open menu groups, list and report
// filters, an order import being checked) but not a sign-out. Kept in memory for this tab.
const values = new Map<string, unknown>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const emit = () => listeners.forEach((listener) => listener());

export function useUiState<T>(key: string, initial: T): [T, (next: T | ((previous: T) => T)) => void] {
  if (!values.has(key)) values.set(key, initial);
  const value = useSyncExternalStore(subscribe, () => values.get(key) as T);
  const setValue = useCallback(
    (next: T | ((previous: T) => T)) => {
      const previous = values.get(key) as T;
      values.set(key, typeof next === "function" ? (next as (p: T) => T)(previous) : next);
      emit();
    },
    [key],
  );
  return [value, setValue];
}

// Sets a choice from outside a page, e.g. the top search opening Tasks with its search already typed in.
export function setUiValue<T>(key: string, value: T) {
  values.set(key, value);
  emit();
}

// Reads a choice once and forgets it: what the top search hands to the next list it opens.
export function takeUiValue<T>(key: string): T | undefined {
  const value = values.get(key) as T | undefined;
  values.delete(key);
  return value;
}

// Forgets every choice, e.g. when another user signs in.
export function resetUiState() {
  values.clear();
  emit();
}
