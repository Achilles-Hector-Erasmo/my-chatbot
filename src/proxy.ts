// Optimistic auth redirect (plan §6). Real checks happen in every route handler / page via requireUser().
// Pass-through for now so the UI can be built from the mockups before auth exists.
// TODO (Phase 1): if there's no Better Auth session cookie (getSessionCookie from "better-auth/cookies"),
// redirect to /sign-in.
import { NextResponse } from "next/server";

export function proxy() {
  return NextResponse.next();
}

export const config = {
  // Skip API routes, the sign-in page, Next internals and files with an extension (public/ assets).
  matcher: ["/((?!api|sign-in|_next/static|_next/image|.*\..*).*)"],
};
