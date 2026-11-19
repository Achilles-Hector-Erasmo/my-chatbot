// POST /api/mcp: our Productivity MCP server (Tasks + Discord). Plan §9b step 3.4. Phase 3.
// Keep this file thin: check x-internal-secret (401 otherwise), read the user's Google token
// from Authorization, then hand off to createServer() in @/mcp-server and
// WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined }) (stateless).
export async function POST() {
  return Response.json({ error: "Not implemented" }, { status: 501 });
}
