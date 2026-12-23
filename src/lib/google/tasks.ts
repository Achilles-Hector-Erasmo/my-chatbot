import "server-only";

// The one place that talks to the Google Tasks REST API (plain fetch). Used by our MCP tools (src/mcp-server/tasks.ts).
export const TASKS_URL = "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks"; // @default = the user's main list

export type GoogleTask = { id: string; title?: string; notes?: string; due?: string; status: string };

// Only the fields we use. Google stores due dates as "2026-11-27T00:00:00.000Z", but only the date counts.
export const toTask = (t: GoogleTask) => ({
  id: t.id,
  title: t.title || "(untitled)",
  notes: t.notes,
  due: t.due?.slice(0, 10),
  status: t.status,
});

/** One call to Google: the user's token, JSON, and a 15 s time limit. */
export const fetchTasks = (token: string, url: string | URL, init: RequestInit = {}) =>
  fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15_000),
  });

/** The user's tasks (the first 50). Throws when Google refuses; the message names the HTTP status. */
export async function listTasks(token: string, { showCompleted = false }: { showCompleted?: boolean } = {}) {
  const url = new URL(TASKS_URL);
  url.searchParams.set("maxResults", "50");
  url.searchParams.set("showCompleted", String(showCompleted));
  url.searchParams.set("showHidden", String(showCompleted)); // tasks ticked off in Google's own apps are "hidden"

  const res = await fetchTasks(token, url);
  if (!res.ok) throw new Error(`Google Tasks returned HTTP ${res.status}.`);
  const { items = [] } = (await res.json()) as { items?: GoogleTask[] };
  return items.map(toTask);
}
