// The saved copy of the user's open Google Tasks: what has to change in it, how old it is, and why it is shown.
// Pure (no clock, no Google, no database), so the tests can pick the tasks and the time.

/** The only fields we save. Notes stay in Google. */
export type SavedTask = { id: string; title: string; due?: string };

/** Compares the copy with the complete list from Google. A task that isn't in that list was completed or deleted, so it leaves the copy. */
export function compareTasks(saved: SavedTask[], fresh: SavedTask[]): { save: SavedTask[]; remove: string[] } {
  const before = new Map(saved.map((t) => [t.id, t]));
  const open = new Set(fresh.map((t) => t.id));
  return {
    save: fresh
      .filter((t) => {
        const old = before.get(t.id);
        return !old || old.title !== t.title || old.due !== t.due;
      })
      .map(({ id, title, due }) => ({ id, title, due })), // drops the notes
    remove: saved.filter((t) => !open.has(t.id)).map((t) => t.id),
  };
}

const ago = new Intl.RelativeTimeFormat("en");

/** "just now", "5 minutes ago", "2 hours ago", "3 days ago". */
export function savedAgo(syncedAt: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - syncedAt.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return ago.format(-minutes, "minute");
  if (minutes < 24 * 60) return ago.format(-Math.floor(minutes / 60), "hour");
  return ago.format(-Math.floor(minutes / (24 * 60)), "day");
}

/** Why there is no list from Google: access has expired or was removed, or anything else (Google is down, too slow, no network). */
export type NoList = "expired" | "failed";

/** listOpenTasks and listEvents name the HTTP status in their error. 401 = Google no longer accepts the token. */
export const whyNoList = (error: unknown): NoList => (String(error).includes("HTTP 401") ? "expired" : "failed");

/** The line above saved tasks that couldn't be updated. */
export const savedNote = (why: NoList, syncedAt: Date, now: Date): string =>
  why === "expired"
    ? `Saved ${savedAgo(syncedAt, now)}. Sign in again to update.`
    : `Couldn't reach Google. Saved ${savedAgo(syncedAt, now)}.`;
