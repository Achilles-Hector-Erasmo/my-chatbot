import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// discord_post: posts to an allowlisted channel through Discord's REST API (plain fetch, bot token). Phase 4f.
// Gemini only ever sees channel NAMES. The ids stay on the server, so it can't post anywhere else.
export type DiscordConfig = { token: string; channels: Record<string, string> }; // name → channel id

const API = "https://discord.com/api/v10";
const MAX_TEXT = 1800; // Discord allows 2000 characters; the rest leaves room for the footer

// Same shapes as in tasks.ts.
const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
const ok = (result: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(result) }],
  structuredContent: result,
});

export function registerDiscord(server: McpServer, { token, channels }: DiscordConfig, userName: string) {
  const names = Object.keys(channels);
  if (names.length === 0) return; // nothing to post to, so don't offer the tool
  // One shared bot posts for everyone, so every post says who asked for it.
  const footer = `\n\n— requested by ${userName.slice(0, 80)} via Chatbot`;

  server.registerTool(
    "discord_post",
    {
      title: "Post to Discord",
      description:
        "Posts a message to one of the team's approved Discord channels. Everyone in the channel sees it right away. " +
        "A line naming the user who asked for it is added automatically.",
      inputSchema: {
        channel: z.enum(names).describe("Which approved channel to post in."),
        text: z.string().min(1).max(MAX_TEXT).describe("The message, as plain text or Discord markdown."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async ({ channel, text }) => {
      const res = await fetch(`${API}/channels/${channels[channel]}/messages`, {
        method: "POST",
        headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
        // parse: [] = never notify anyone, even if the text says @everyone or names someone
        body: JSON.stringify({ content: text + footer, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) {
        const message = (await res.json()) as { id: string; timestamp: string };
        return ok({ channel, messageId: message.id, timestamp: message.timestamp });
      }
      // Never write "HTTP 401" here: agent-loop.ts reads that as "the Google sign-in expired".
      if (res.status === 401) return fail("Discord rejected the bot token. The app owner must check DISCORD_BOT_TOKEN.");
      if (res.status === 403) return fail(`The bot isn't allowed to post in #${channel}. It needs the Send Messages permission there.`);
      if (res.status === 404) return fail(`Discord can't find #${channel}. The app owner must check DISCORD_ALLOWED_CHANNELS.`);
      if (res.status === 429) {
        const { retry_after = 1 } = (await res.json().catch(() => ({}))) as { retry_after?: number };
        return fail(`Discord is limiting how fast the bot can post. Try again in ${Math.ceil(retry_after)} s.`);
      }
      return fail(`Discord returned an error (status ${res.status}).`);
    },
  );
}