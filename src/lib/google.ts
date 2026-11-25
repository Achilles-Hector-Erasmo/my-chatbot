import "server-only";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { auth } from "./auth";
import { db } from "./db";
import { account } from "./db/schema";

// The signed-in user's Google access token. Better Auth refreshes it when it has expired.
// null = no Google account linked, or the refresh failed (Testing mode: refresh tokens die after 7 days).
export async function getGoogleToken(userId: string): Promise<string | null> {
  const [google] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "google")));
  if (!google) return null;
  try {
    const { accessToken } = await auth.api.getAccessToken({ body: { accountId: google.id }, headers: await headers() });
    return accessToken ?? null;
  } catch (e) {
    console.error("[google token]", e instanceof Error ? e.message : "refresh failed");
    return null;
  }
}