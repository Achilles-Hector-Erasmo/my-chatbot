// Zod-validated env vars. Imported by server code only; throws on first import if anything is wrong.
// Later-phase keys are optional for now, Flip them to required when you build that phase.
import "server-only";
import { z } from "zod";
import { parseModels } from "./ai/models";

// Zod-validated env vars (every key in .env.example). Parse DISCORD_ALLOWED_CHANNELS as a name→id JSON map. Fail fast at startup. Phase 0/1.

// "KEY=" in .env.local arrives as "" - treat it as missing.
const blankToUndefined = (v: unknown) => (v === "" ? undefined : v);
const required = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());

// DISCORD_ALLOWED_CHANNELS='{"team-updates":"123456789"}' -> { "team-updates": "123456789" }
const channelMap = z
    .string()
    .transform((s, ctx) => {
        try {
            return JSON.parse(s) as unknown;
        } catch {
            ctx.addIssue({ code: "custom", message: "must be a JSON object" });
            return z.NEVER;
        }
    })
    .pipe(z.record(z.string(), z.string().regex(/^\d+$/, "channel IDs are digits")));

const modelList = z.string().transform((s, ctx) =>{
    try {
        return parseModels(s);
    } catch (e) {
        ctx.addIssue({ code: "custom", message: e instanceof Error ? e.message : "invalid model list" });
        return z.NEVER;
    }
});

const schema = z.object ({
    // Phase 1: database + auth
    DATABASE_URL: required(z.string().startsWith("postgres")),
    BETTER_AUTH_SECRET: required(z.string().min(32)),
    BETTER_AUTH_URL: required(z.url()),
    GOOGLE_CLIENT_ID: required(z.string()),
    GOOGLE_CLIENT_SECRET: required(z.string()),

    // Phase 2: Gemini
    GEMINI_API_KEY: required(z.string()),
    GEMINI_MODELS: required(modelList),

    // Phase 3: MCP servers (Google ones have defaults in .env.example)
    GOOGLE_CALENDAR_MCP_URL: required(z.url()),
    GOOGLE_GMAIL_MCP_URL: required(z.url()),
    OUR_MCP_URL: required(z.url()),
    INTERNAL_MCP_SECRET: required(z.string().min(32)),

    // Phase 4: Discord
    DISCORD_BOT_TOKEN: optional(z.string()),
    DISCORD_ALLOWED_CHANNELS: optional(channelMap),

    // drizzle-kit only (drizzle.config.ts reads process.env directly)
    DATABASE_URL_UNPOOLED: optional(z.string().startsWith("postgres")),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
    throw new Error(`Invalid environment variables (.env.local):\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;