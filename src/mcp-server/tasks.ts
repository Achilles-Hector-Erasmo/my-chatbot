import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { fetchTasks, listTasks, TASKS_URL, toTask, type GoogleTask } from "@/lib/google/tasks";

// Google Tasks tools via the REST API (plain fetch). Plan §9b. tasks_list: Phase 3. tasks_create, tasks_complete: Phase 4.
// The two write tools are NOT in the registry allowlist yet, so Gemini can't see them until approvals exist (Phase 4c).
// The URL, the fetch helper and the list reader live in src/lib/google/tasks.ts.

const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
const ok = (result: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  structuredContent: result,
});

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
    // If Google refuses, listTasks throws and the MCP SDK turns that into an error result with the same message.
    async ({ showCompleted }) => ok({ tasks: await listTasks(googleToken, { showCompleted }) }),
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
      const res = await fetchTasks(googleToken, TASKS_URL, {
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
      const res = await fetchTasks(googleToken, `${TASKS_URL}/${encodeURIComponent(taskId)}`, {
        method: "PATCH", // PATCH changes only the fields we send
        body: JSON.stringify({ status: "completed" }),
      });
      if (res.status === 404) return fail("No task with that id. Call tasks_list to get current ids.");
      if (!res.ok) return fail(`Google Tasks returned HTTP ${res.status}.`);
      return ok({ task: toTask((await res.json()) as GoogleTask) });
    },
  );
}