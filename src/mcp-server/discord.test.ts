import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer, type ServerContext } from "./index";

// Same idea as tasks.test.ts: our real MCP server in memory, with a fake fetch, so nothing reaches Discord.
const DISCORD = { token: "bot-token", channels: { "team-updates": "111", standup: "222" } };
const fetchMock = vi.fn();
let client: Client;

/** Starts the server as Ann Lee with Discord set up; `changes` swaps parts of that. */
async function connect(changes: Partial<ServerContext> = {}) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer({ googleToken: "g", userName: "Ann Lee", discord: DISCORD, ...changes }).connect(serverSide);
  client = new Client({ name: "test", version: "0" });
  await client.connect(clientSide);
}

/** Makes the fake fetch answer once with this status and JSON body. */
const discordReplies = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

const post = (args: Record<string, unknown>) => client.callTool({ name: "discord_post", arguments: args });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(async () => {
  await client.close();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("our Discord MCP tool", () => {
  it("offers only the allowlisted channel names, and only when Discord is set up", async () => {
    await connect();
    const { tools } = await client.listTools();
    const discord = tools.find((t) => t.name === "discord_post");
    expect(discord?.inputSchema.properties?.channel).toMatchObject({ enum: ["team-updates", "standup"] });
    await client.close();

    await connect({ discord: undefined }); // no bot token or channels in .env.local
    expect((await client.listTools()).tools.map((t) => t.name)).not.toContain("discord_post");
  });

  it("posts to the channel's id with the bot token, adds the footer, and pings nobody", async () => {
    await connect();
    discordReplies(200, { id: "m1", timestamp: "2026-12-01T07:20:00.000000+00:00" });

    const result = await post({ channel: "team-updates", text: "Hello @everyone" });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect([url, init.method]).toEqual(["https://discord.com/api/v10/channels/111/messages", "POST"]);
    expect(new Headers(init.headers).get("authorization")).toBe("Bot bot-token");
    expect(JSON.parse(String(init.body))).toEqual({
      content: "Hello @everyone\n\n— requested by Ann Lee via Chatbot",
      allowed_mentions: { parse: [] }, // the text still says @everyone, but nobody gets a notification
    });
    expect(result.structuredContent).toEqual({
      channel: "team-updates",
      messageId: "m1",
      timestamp: "2026-12-01T07:20:00.000000+00:00",
    });
  });

  it.each([
    ["a channel that isn't on the allowlist", { channel: "general", text: "Hi" }],
    ["an empty message", { channel: "standup", text: "" }],
    ["a message over 1800 characters", { channel: "standup", text: "x".repeat(1801) }],
  ])("refuses %s before calling Discord", async (_, args) => {
    await connect();
    const result = await post(args);
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("Invalid arguments"); // refused by the Zod schema
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the whole message within Discord's 2000-character limit, even with a very long name", async () => {
    await connect({ userName: "N".repeat(500) });
    discordReplies(200, { id: "m1", timestamp: "2026-12-01T07:20:00.000000+00:00" });

    await post({ channel: "standup", text: "x".repeat(1800) });

    const { content } = JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
    expect(content.length).toBeLessThanOrEqual(2000);
  });

  it.each([
    [401, {}, "bot token"],
    [403, {}, "isn't allowed to post in #standup"],
    [429, { retry_after: 2.5 }, "Try again in 3 s"],
  ])("Discord %i → a clear error", async (status, body, text) => {
    await connect();
    discordReplies(status, body);

    const result = await post({ channel: "standup", text: "Hi" });

    expect(result.isError).toBe(true);
    const message = JSON.stringify(result.content);
    expect(message).toContain(text);
    expect(message).not.toContain("HTTP 401"); // agent-loop.ts reads that as "reconnect Google"
  });
});