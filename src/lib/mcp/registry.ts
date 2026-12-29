import "server-only";
import type { FunctionDeclaration } from "@google/genai";
import type { McpSession, ServerName } from "./client";

// Server list (hosted Calendar, hosted Gmail, ours), tool allowlist, MCP schema → Gemini functionDeclarations. Phase 3.
// Which tools Gemini may see (allowlist) and which server each one lives on.
// Anything not listed here (label_*, …) is never shown to Gemini, and Gemini can't call it.
// tasks_get and tasks_same_name are left out on purpose: only the app calls them, for approval cards (target.ts, duplicate.ts).
// Phase 4: write tools are listed too. They only run after policy.ts says so (agent-loop.ts asks it every time).
const ALLOWED: Record<ServerName, string[]> = {
  calendar: [
    "list_events", "get_event", "search_events", "list_calendars", "suggest_time",
    "create_event", "update_event", "delete_event", "respond_to_event",
  ],
  gmail: ["search_threads", "get_thread", "get_message", "create_draft"],
  productivity: ["tasks_list", "tasks_create", "tasks_update", "tasks_complete", "tasks_delete", "discord_post"],
};
const SERVERS = Object.keys(ALLOWED) as ServerName[];

export const serverOf = (tool: string) => SERVERS.find((s) => ALLOWED[s].includes(tool));

// Tool lists are the same for every user and rarely change, so keep them in memory for an hour.
const HOUR = 60 * 60 * 1000;
const cache = new Map<ServerName, { at: number; declarations: FunctionDeclaration[] }>();

async function declarationsFor(session: McpSession, server: ServerName) {
  const hit = cache.get(server);
  if (hit && Date.now() - hit.at < HOUR) return hit.declarations;

  const tools = await session.listTools(server);
  const declarations = tools
    .filter((t) => ALLOWED[server].includes(t.name))
    .map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.inputSchema }));
  cache.set(server, { at: Date.now(), declarations });
  return declarations;
}

/** Declarations from every server that answered. One server being down must not break the chat. */
export async function loadTools(session: McpSession): Promise<FunctionDeclaration[]> {
  const results = await Promise.allSettled(SERVERS.map((s) => declarationsFor(session, s)));
  return results.flatMap((r, i) => {
    if (r.status === "fulfilled") return r.value;
    console.error(`[mcp ${SERVERS[i]}] tools/list failed:`, r.reason instanceof Error ? r.reason.message : r.reason);
    return [];
  });
}