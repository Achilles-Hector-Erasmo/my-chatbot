import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { countSameName } from "@/lib/google/same-name";
import { fetchTasks, listOpenTasks, listTasks, TASKS_URL, toTask, type GoogleTask } from "@/lib/google/tasks";

// Google Tasks tools via the REST API (plain fetch). Plan §9b; tasks_update, tasks_delete and tasks_get: S3; tasks_same_name: C14.
// Gemini sees only the tools on the registry's allowlist. tasks_get and tasks_same_name stay off it: the app uses them for approval cards.
// The URL, the fetch helper and the list reader live in src/lib/google/tasks.ts.

const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
const ok = (result: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  structuredContent: result,
});

// The id comes from Gemini, so encode it: "a/../b" must stay one path segment, not change the URL.
const taskUrl = (taskId: string) => `${TASKS_URL}/${encodeURIComponent(taskId)}`;
const NO_TASK = "No task with that id. Call tasks_list to get current ids.";
/** Google's refusal of a call about one task, in words. */
const refused = (status: number) => fail(status === 404 ? NO_TASK : `Google Tasks returned HTTP ${status}.`);

const taskId = z
  .string()
  .min(1)
  .max(200)
  // Encoding leaves dots alone, and in a URL "." and ".." mean this folder and the one above: the whole list, not a task.
  .refine((id) => id !== "." && id !== "..", "Not a task id.")
  .describe("The task's id, from tasks_list.");
const toGoogleDate = (due?: string) => (due ? `${due}T00:00:00.000Z` : undefined);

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
        body: JSON.stringify({ title, notes, due: toGoogleDate(due) }),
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
      inputSchema: { taskId },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ taskId }) => {
      const res = await fetchTasks(googleToken, taskUrl(taskId), {
        method: "PATCH", // PATCH changes only the fields we send
        body: JSON.stringify({ status: "completed" }),
      });
      if (!res.ok) return refused(res.status);
      return ok({ task: toTask((await res.json()) as GoogleTask) });
    },
  );

  server.registerTool(
    "tasks_update",
    {
      title: "Update task",
      description:
        "Changes one task's title, notes or due date. Send only the fields to change; the others stay as they are. Get the task's id from tasks_list first.",
      inputSchema: {
        taskId,
        title: z.string().min(1).max(1024).optional().describe("New title."),
        notes: z.string().max(8192).optional().describe("New details. Replaces the old ones."),
        due: z.iso.date().optional().describe("New due date, YYYY-MM-DD. A due date can be changed, not removed."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ taskId, title, notes, due }) => {
      if (title === undefined && notes === undefined && due === undefined) {
        return fail("Nothing to change. Send a new title, notes or due date.");
      }
      const res = await fetchTasks(googleToken, taskUrl(taskId), {
        method: "PATCH",
        body: JSON.stringify({ title, notes, due: toGoogleDate(due) }), // JSON drops the undefined ones
      });
      if (!res.ok) return refused(res.status);
      return ok({ task: toTask((await res.json()) as GoogleTask) });
    },
  );

  server.registerTool(
    "tasks_delete",
    {
      title: "Delete task",
      description: "Deletes one task. This can't be undone. Get the task's id from tasks_list first.",
      inputSchema: { taskId },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ taskId }) => {
      const res = await fetchTasks(googleToken, taskUrl(taskId), { method: "DELETE" });
      if (!res.ok) return refused(res.status);
      return ok({ deleted: taskId }); // Google answers 204 with no body
    },
  );

  server.registerTool(
    "tasks_get",
    {
      title: "Get task",
      description: "Returns one task by its id.",
      inputSchema: { taskId },
      annotations: { readOnlyHint: true },
    },
    async ({ taskId }) => {
      const res = await fetchTasks(googleToken, taskUrl(taskId));
      if (!res.ok) return refused(res.status);
      const task = (await res.json()) as GoogleTask;
      return task.deleted ? fail(NO_TASK) : ok({ task: toTask(task) });
    },
  );

  server.registerTool(
    "tasks_same_name",
    {
      title: "Count tasks with a name",
      description: "Counts the open tasks that have this name, and gives the earliest due date among them.",
      inputSchema: { title: z.string().min(1).max(1024).describe("The name to look for.") },
      annotations: { readOnlyHint: true },
    },
    // Every open task, not tasks_list's first 50. If any page fails, this throws and the SDK makes it an error result.
    async ({ title }) => ok(countSameName(await listOpenTasks(googleToken), title)),
  );
}