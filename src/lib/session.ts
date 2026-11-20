// requireUser(): auth.api.getSession({ headers }) → user, or 401 / redirect to /sign-in. Call it inside <Suspense> in pages (Cache Components). Phase 1.
import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "./auth";

// One session lookup per request, however many components ask.
export const getUser = cache(async () => {
    const session = await auth.api.getSession({ headers: await headers() });
    return session?.user ?? null;
});

// Pages: call inside a <Suspense> boundary (Cache Components). Redirects if signed out.
export async function requireUser() {
    const user = await getUser();
    if (!user) redirect("/sign-in");
    return user
}

// Route handlers: use getUser() and return 401 yourself, e.g.
//   const user = await getUser();
//   if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });