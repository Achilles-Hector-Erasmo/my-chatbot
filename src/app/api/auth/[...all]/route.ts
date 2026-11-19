// Better Auth catch-all route. Phase 1.
// TODO: export const { GET, POST } = toNextJsHandler(auth);  (from "better-auth/next-js")
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

export const { GET, POST } = toNextJsHandler(auth);
