import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// tasks_list via the Google Tasks REST API (plain fetch). Due dates are date-only. Plan §9b. Phase 3.
// tasks_create and tasks_complete come in Phase 4, together with approvals.
const TASKS_URL = "https://tasks.googleapis.com/tasks/v1/lists/@default/tasks"; // @default = the user's main list

type GoogleTask = { id: string; title?: string; notes?: string; due?: string; status: string };

const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });

export function registerTasks(server: McpServer, googleToken: string) {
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

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${googleToken}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return fail(`Google Tasks returned HTTP ${res.status}.`);

      const { items = [] } = (await res.json()) as { items?: GoogleTask[] };
      const tasks = items.map((t) => ({
        id: t.id,
        title: t.title || "(untitled)",
        notes: t.notes,
        due: t.due?.slice(0, 10),
        status: t.status,
      }));
      const result = { tasks };
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }], structuredContent: result };
    },
  );
}