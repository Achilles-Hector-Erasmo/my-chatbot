// POST /api/mcp: our Productivity MCP server. Plan §9b step 3.4. Phase 3.
// Only our own backend may call it: x-internal-secret must match, and Authorization carries the user's Google token.
import { timingSafeEqual } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { env } from "@/lib/env";
import { createServer } from "@/mcp-server";

function validSecret(given: string | null) {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(env.INTERNAL_MCP_SECRET);
  return a.length === b.length && timingSafeEqual(a, b); // same time whether 1 or all characters are wrong
}

export async function POST(request: Request) {
  const googleToken = request.headers.get("authorization")?.replace(/^Bearer /i, "");
  if (!validSecret(request.headers.get("x-internal-secret")) || !googleToken) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const server = createServer({ googleToken });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: every request stands alone (works on serverless)
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}