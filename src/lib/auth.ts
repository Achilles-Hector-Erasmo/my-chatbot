import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "./db";
import * as schema from "./db/schema";

// Better Auth server config: Google provider (scopes §3.1, accessType offline, prompt consent), Drizzle adapter, account.encryptOAuthTokens: true. Phase 1.
// Reads BETTER_AUTH_SECRET and BETTER_AUTH_URL from the environment automatically.
export const auth = betterAuth({
    database: drizzleAdapter(db, {provider: "pg", schema}),
    socialProviders: {
        google: {
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            accessType: "offline",
            prompt: "consent",
            scope: [
                "https://www.googleapis.com/auth/calendar.events",
                "https://www.googleapis.com/auth/gmail.readonly",
                "https://www.googleapis.com/auth/gmail.compose",
            ],
        },
    },
    account: {
        encryptOAuthTokens: true, // Google tokens encrypted in the account table
    },
    plugins: [nextCookies()], // nextCookies for session validation stuffs
});
