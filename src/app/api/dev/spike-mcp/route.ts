// DEV ONLY: Phase 0 spike. Talks to Google's hosted MCP servers (Calendar, Gmail) with the signed-in user's Google token.
//   GET /api/dev/spike-mcp                                       → list tools, save docs/mcp-tools-snapshot.json
//   GET /api/dev/spike-mcp?server=calendar&tool=NAME&args={...}  → call one tool, return the raw result
// The terminal shows one "[mcp …]" line per HTTP request. Delete this folder once Phase 3's src/lib/mcp/client.ts exists.
import { headers } from "next/headers";
import { mkdir, writeFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { account } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { getUser } from "@/lib/session";

const SERVERS = {
  calendar: env.GOOGLE_CALENDAR_MCP_URL,
  gmail: env.GOOGLE_GMAIL_MCP_URL,
} as const;
type ServerName = keyof typeof SERVERS;

// HTTP status in errors; bodies truncated so the snapshot stays readable.
const errorMessage = (e: unknown) => {
  const code = (e as { code?: number }).code;
  const text = e instanceof Error ? e.message : String(e);
  return `${code ? `[HTTP ${code}] ` : ""}${text.slice(0, 500)}`;
};

async function connect(server: ServerName, accessToken: string) {
  const client = new Client({ name: "my-chatbot-spike", version: "0.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(SERVERS[server]), {
    requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
    // Log which JSON-RPC call got which HTTP status (all headers on failures; 405 on GET is normal).
    fetch: async (url, init) => {
      const res = await fetch(url, init);
      const rpc = typeof init?.body === "string" ? (JSON.parse(init.body) as { method?: string }).method : undefined;
      console.log(`[mcp ${server}] ${init?.method ?? "GET"} ${rpc ?? "-"} → ${res.status}`);
      if (!res.ok && res.status !== 405) {
        console.log(`[mcp ${server}] ${res.status} headers:`, Object.fromEntries(res.headers));
      }
      return res;
    },
  });
  await client.connect(transport);
  return client;
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return new Response("Not found", { status: 404 });

  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });

  const [google] = await db
    .select({ id: account.id, scope: account.scope })
    .from(account)
    .where(and(eq(account.userId, user.id), eq(account.providerId, "google")));
  if (!google) return Response.json({ error: "No Google account linked" }, { status: 400 });

  // Better Auth refreshes the access token with the stored refresh token if it has expired.
  const { accessToken } = await auth.api.getAccessToken({
    body: { accountId: google.id },
    headers: await headers(),
  });
  if (!accessToken) return Response.json({ error: "No Google access token" }, { status: 400 });

  // The token's real scopes, straight from Google (account.scope in the DB is NOT updated on re-sign-in).
  const tokenInfo = (await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
  ).then((r) => r.json())) as { scope?: string };
  const params = new URL(request.url).searchParams;
  const server = params.get("server");
  const tool = params.get("tool");

  // Mode 2: call one tool
  if (server || tool) {
    if (!server || !(server in SERVERS) || !tool) {
      return Response.json({ error: "Need server=calendar|gmail and tool=NAME" }, { status: 400 });
    }
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(params.get("args") ?? "{}");
    } catch {
      return Response.json({ error: "args must be JSON" }, { status: 400 });
    }
    try {
      const client = await connect(server as ServerName, accessToken);
      try {
        return Response.json(await client.callTool({ name: tool, arguments: args }));
      } finally {
        await client.close();
      }
    } catch (e) {
      return Response.json({ error: errorMessage(e) }, { status: 502 });
    }
  }

  // Mode 1: list every server's tools and save a snapshot
  const snapshot = {
    takenAt: new Date().toISOString(),
    tokenScopes: tokenInfo.scope?.split(" ") ?? [],       // real scope from Google tokeninfo
    dbScopes: google.scope?.split(",") ?? [],            // stale after re-sign-in (Better Auth design)
    servers: {} as Record<string, unknown>,
  };
  for (const name of Object.keys(SERVERS) as ServerName[]) {
    try {
      const client = await connect(name, accessToken);
      try {
        const { tools } = await client.listTools();
        snapshot.servers[name] = { ok: true, toolCount: tools.length, tools };
      } finally {
        await client.close();
      }
    } catch (e) {
      snapshot.servers[name] = { ok: false, error: errorMessage(e) };
    }
  }

  await mkdir("docs", { recursive: true });
  await writeFile("docs/mcp-tools-snapshot.json", JSON.stringify(snapshot, null, 2));
  return Response.json(snapshot);
}