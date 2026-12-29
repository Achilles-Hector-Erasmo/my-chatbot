import { expect, it, vi } from "vitest";
import type { McpSession, ServerName } from "./client";
import { loadTools, serverOf } from "./registry";

// What Gemini may see. The session is a fake; each server lists more tools than we allow.
const LISTED: Record<ServerName, string[]> = {
  calendar: ["list_events", "update_event", "delete_event", "respond_to_event", "made_up_calendar_tool"],
  gmail: ["search_threads", "label_thread", "send_message"],
  productivity: ["tasks_list", "tasks_update", "tasks_delete", "tasks_get", "tasks_same_name", "made_up_task_tool"],
};

it("offers Gemini the allowed tools only: the edit tools are in, the app's own lookups and unknown ones are not", async () => {
  const listTools = vi.fn(async (server: ServerName) => LISTED[server].map((name) => ({ name, inputSchema: { type: "object" } })));
  const tools = await loadTools({ listTools } as unknown as McpSession);
  expect(tools.map((t) => t.name).sort()).toEqual(
    ["list_events", "update_event", "delete_event", "respond_to_event", "search_threads", "tasks_list", "tasks_update", "tasks_delete"].sort(),
  );
});

it("knows the server of each edit tool, and none for the app's own lookups", () => {
  for (const tool of ["update_event", "delete_event", "respond_to_event"]) expect(serverOf(tool)).toBe("calendar");
  for (const tool of ["tasks_update", "tasks_delete"]) expect(serverOf(tool)).toBe("productivity");
  // So executeTool refuses them, even if the model makes the name up.
  for (const tool of ["tasks_get", "tasks_same_name"]) expect(serverOf(tool)).toBeUndefined();
});
