import "server-only";

// The one place that talks to the Google Tasks REST API (plain fetch). Used by our MCP tools (src/mcp-server/tasks.ts)
// and the home screen (src/components/today/TodayPanel.tsx).
export const TASKS_URL = "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks"; // @default = the user's main list

export type GoogleTask = { id: string; title?: string; notes?: string; due?: string; status: string; deleted?: boolean };

// Only the fields we use. Google stores due dates as "2026-11-27T00:00:00.000Z", but only the date counts.
export const toTask = (t: GoogleTask) => ({
  id: t.id,
  title: t.title || "(untitled)",
  notes: t.notes,
  due: t.due?.slice(0, 10),
  status: t.status,
});

/** One call to Google: the user's token, JSON, and a 15 s time limit (unless `init` brings its own signal). */
export const fetchTasks = (token: string, url: string | URL, init: RequestInit = {}) =>
  fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: init.signal ?? AbortSignal.timeout(15_000),
  });

type ListOptions = {
  showCompleted?: boolean;
  limit?: number; // Google's maximum is 100
  dueMax?: string; // YYYY-MM-DD. Google doesn't say if that day itself counts, so ask for a day more than you need
};

/** The user's tasks, in no useful order. Throws when Google refuses; the message names the HTTP status. */
export async function listTasks(token: string, { showCompleted = false, limit = 50, dueMax }: ListOptions = {}) {
  const url = new URL(TASKS_URL);
  url.searchParams.set("maxResults", String(limit));
  if (dueMax) url.searchParams.set("dueMax", `${dueMax}T00:00:00.000Z`);
  url.searchParams.set("showCompleted", String(showCompleted));
  url.searchParams.set("showHidden", String(showCompleted)); // tasks ticked off in Google's own apps are "hidden"

  const res = await fetchTasks(token, url);
  if (!res.ok) throw new Error(`Google Tasks returned HTTP ${res.status}.`);
  const { items = [] } = (await res.json()) as { items?: GoogleTask[] };
  return items.map(toTask);
}

/** All open tasks of the main list, however many pages that takes. One time limit for all pages together.
 *  Throws if any page fails: half a list would look as if the other tasks were done. */
export async function listOpenTasks(token: string) {
  const signal = AbortSignal.timeout(15_000);
  const tasks = new Map<string, ReturnType<typeof toTask>>(); // by id: a task that moves while we read can be on two pages
  const url = new URL(TASKS_URL);
  url.searchParams.set("maxResults", "100"); // Google's maximum
  url.searchParams.set("showCompleted", "false");
  for (;;) {
    const res = await fetchTasks(token, url, { signal });
    if (!res.ok) throw new Error(`Google Tasks returned HTTP ${res.status}.`);
    const { items = [], nextPageToken } = (await res.json()) as { items?: GoogleTask[]; nextPageToken?: string };
    for (const item of items) tasks.set(item.id, toTask(item));
    if (!nextPageToken) return [...tasks.values()];
    url.searchParams.set("pageToken", nextPageToken);
  }
}
