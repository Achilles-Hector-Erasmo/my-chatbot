// POST /api/tool-calls/[id]  { decision: "approve" | "reject" } → NDJSON stream. Plan §5.3 step 6. Phase 4.
// Approve runs the input STORED on the server, never one sent by the browser.
// Atomic: UPDATE … WHERE status = 'awaiting_approval' AND user_id = … RETURNING (404 if no row).
export async function POST(_request: Request, ctx: RouteContext<"/api/tool-calls/[id]">) {
  const { id } = await ctx.params;
  return Response.json({ error: "Not implemented", id }, { status: 501 });
}
