import { useEffect, useState } from "react";

// A value once it has stopped changing for a moment, e.g. a search to send once typing pauses.
export const SETTLE_DELAY_MS = 300;
export function useSettled<T>(value: T, delay = SETTLE_DELAY_MS) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
