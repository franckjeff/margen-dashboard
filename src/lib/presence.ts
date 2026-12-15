import { useEffect } from "react";
import { supabase } from "./supabase";
import { readViewAs } from "./viewAs";

// Who's online. While the app is open and its tab in front, it tells the database "still here" about once a minute
// (note_presence), so admins see on the Users list who's using it. A View as tab never does: it isn't that person.
export const PRESENCE_EVERY_MS = 60_000;
// Seen within this long counts as online.
export const ONLINE_FOR_MS = 3 * 60_000;

export function usePresence() {
  useEffect(() => {
    if (readViewAs()) return;
    const note = () => {
      if (document.visibilityState === "visible") void supabase.rpc("note_presence").then(() => undefined);
    };
    note();
    const timer = window.setInterval(note, PRESENCE_EVERY_MS);
    document.addEventListener("visibilitychange", note);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", note);
    };
  }, []);
}

export const isOnline = (lastSeen: string | null, now = Date.now()) => Boolean(lastSeen) && now - new Date(lastSeen!).getTime() < ONLINE_FOR_MS;

// "just now", "5 minutes ago", "2 hours ago", "3 days ago", or the date for older.
export function timeAgo(date: string, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(date).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
