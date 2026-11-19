// Better Auth catch-all route. Phase 1.
// TODO: export const { GET, POST } = toNextJsHandler(auth);  (from "better-auth/next-js")
const notImplemented = () => Response.json({ error: "Not implemented" }, { status: 501 });
export const GET = notImplemented;
export const POST = notImplemented;
