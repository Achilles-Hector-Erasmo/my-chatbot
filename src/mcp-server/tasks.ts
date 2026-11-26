import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// Google Tasks tools via the REST API (plain fetch). Plan §9b. tasks_list: Phase 3. tasks_create, tasks_complete: Phase 4.
// The two write tools are NOT in the registry allowlist yet, so Gemini can't see them until approvals exist (Phase 4c).
const TASKS_URL = "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks"; // @default = the user's main list

type GoogleTask = { id: string; title?: string; notes?: string; due?: string; status: string };

const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
const ok = (result: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  structuredContent: result,
});

// Only the fields we use. Google stores due dates as "2026-11-27T00:00:00.000Z", but only the date counts.
const toTask = (t: GoogleTask) => ({
  id: t.id,
  title: t.title || "(untitled)",
  notes: t.notes,
  due: t.due?.slice(0, 10),
  status: t.status,
});

export function registerTasks(server: McpServer, googleToken: string) {
  // Every call to Google: the user's token, JSON, and a 15 s time limit.
  const google = (url: string | URL, init: RequestInit = {}) =>
    fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${googleToken}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15_000),
    });

  server.registerTool(
    "tasks_list",
    {
      title: "List tasks",
      description:
        "Lists tasks from the user's default Google Tasks list. Due dates are dates only (YYYY-MM-DD), with no time of day.",
      inputSchema: { showCompleted: z.boolean().optional().describe("Include completed tasks. Default: false.") },
      annotations: { readOnlyHint: true },
    },
    async ({ showCompleted = false }) => {
      const url = new URL(TASKS_URL);
      url.searchParams.set("maxResults", "50");
      url.searchParams.set("showCompleted", String(showCompleted));
      url.searchParams.set("showHidden", String(showCompleted)); // tasks ticked off in Google's own apps are "hidden"

      const res = await google(url);
      if (!res.ok) return fail(`Google Tasks returned HTTP ${res.status}.`);
      const { items = [] } = (await res.json()) as { items?: GoogleTask[] };
      return ok({ tasks: items.map(toTask) });
    },
  );

  server.registerTool(
    "tasks_create",
    {
      title: "Create task",
      description: "Creates a task in the user's default Google Tasks list. Due dates are dates only (YYYY-MM-DD).",
      inputSchema: {
        title: z.string().min(1).max(1024).describe("Task title."),
        notes: z.string().max(8192).optional().describe("Optional details."),
        due: z.iso.date().optional().describe("Optional due date, YYYY-MM-DD."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ title, notes, due }) => {
      const res = await google(TASKS_URL, {
        method: "POST",
        body: JSON.stringify({ title, notes, due: due ? `${due}T00:00:00.000Z` : undefined }),
      });
      if (!res.ok) return fail(`Google Tasks returned HTTP ${res.status}.`);
      return ok({ task: toTask((await res.json()) as GoogleTask) });
    },
  );

  server.registerTool(
    "tasks_complete",
    {
      title: "Complete task",
      description: "Marks one task as completed. Get the task's id from tasks_list first.",
      inputSchema: { taskId: z.string().min(1).max(200).describe("The task's id, from tasks_list.") },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ taskId }) => {
      // The id comes from Gemini, so encode it: "a/../b" must stay one path segment, not change the URL.
      const res = await google(`${TASKS_URL}/${encodeURIComponent(taskId)}`, {
        method: "PATCH", // PATCH changes only the fields we send
        body: JSON.stringify({ status: "completed" }),
      });
      if (res.status === 404) return fail("No task with that id. Call tasks_list to get current ids.");
      if (!res.ok) return fail(`Google Tasks returned HTTP ${res.status}.`);
      return ok({ task: toTask((await res.json()) as GoogleTask) });
    },
  );
}