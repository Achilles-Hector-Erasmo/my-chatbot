import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerDiscord, type DiscordConfig } from "./discord";
import { registerTasks } from "./tasks";

// Our Productivity MCP server: Google Tasks (Phase 3/4) and Discord (4f). One server per request (stateless). Plan §9b step 3.
// discord is undefined when .env.local has no bot token or channels; then Gemini never sees discord_post.
export type ServerContext = { googleToken: string; userName?: string; discord?: DiscordConfig };

export function createServer({ googleToken, userName = "a Chatbot user", discord }: ServerContext) {
  const server = new McpServer({ name: "productivity", version: "0.1.0" });
  registerTasks(server, googleToken);
  if (discord) registerDiscord(server, discord, userName);
  return server;
}