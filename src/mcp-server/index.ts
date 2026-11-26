import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTasks } from "./tasks";

// createServer(ctx: { googleToken, userName }): new McpServer + registerTool for tasks and discord. Plan §9b step 3. Phase 3.
// Out Productivity MCP server: Tasks now, Discord in Phase 4. One server per request (stateless). Plan §9b step 3.
export function createServer({ googleToken }: { googleToken: string }) {
    const server = new McpServer({ name: "productivity", version: "0.1.0" });
    registerTasks(server, googleToken);
    return server;
}
