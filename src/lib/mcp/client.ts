import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema, ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { env } from "../env";

// One McpSession per chat turn: connects to a server the first time it is needed, reuses it, closes everything at the end.
const SERVER_URLS = {
  calendar: env.GOOGLE_CALENDAR_MCP_URL,
  gmail: env.GOOGLE_GMAIL_MCP_URL,
  productivity: env.OUR_MCP_URL, // our own /api/mcp
} as const;
export type ServerName = keyof typeof SERVER_URLS;

const TIMEOUT = { timeout: 15_000 };

async function connect(server: ServerName, googleToken: string, userName: string) {
  const headers: Record<string, string> = { Authorization: `Bearer ${googleToken}` };
  if (server === "productivity") {
    // Only for our own server, never sent to Google.
    headers["x-internal-secret"] = env.INTERNAL_MCP_SECRET;
    headers["x-user-name"] = encodeURIComponent(userName); // for the Discord footer; headers only allow plain ASCII ("José" → "Jos%C3%A9")
  }

  const client = new Client({ name: "my-chatbot", version: "0.1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(SERVER_URLS[server]), { requestInit: { headers } }), TIMEOUT);
  return client;
}

export function createMcpSession(googleToken: string, userName: string) {
  const clients = new Map<ServerName, Promise<Client>>();

  function get(server: ServerName) {
    let client = clients.get(server);
    if (!client) {
      client = connect(server, googleToken, userName);
      client.catch(() => clients.delete(server)); // a failed connect may be tried again
      clients.set(server, client);
    }
    return client;
  }

  return {
    // request() instead of client.listTools()/callTool(): those also check Google's preview output against its own
    // schema, so a small mismatch on Google's side would fail the whole call.
    async listTools(server: ServerName) {
      const client = await get(server);
      return (await client.request({ method: "tools/list" }, ListToolsResultSchema, TIMEOUT)).tools;
    },
    async callTool(server: ServerName, name: string, args: Record<string, unknown>, signal: AbortSignal) {
      const client = await get(server);
      const request = { method: "tools/call" as const, params: { name, arguments: args } };
      return client.request(request, CallToolResultSchema, { ...TIMEOUT, signal });
    },
    async close() {
      await Promise.allSettled([...clients.values()].map(async (client) => (await client).close()));
    },
  };
}

export type McpSession = ReturnType<typeof createMcpSession>;