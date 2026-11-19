// PATCH  /api/conversations/[id]  { title? } | { approvalMode? } → updated row
// DELETE /api/conversations/[id]  → 204 (cascades). Plan §5.1. Phase 2 / 4.
// Both: 404 unless the conversation belongs to the session user (FR-3).
export async function PATCH(_request: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const { id } = await ctx.params;
  return Response.json({ error: "Not implemented", id }, { status: 501 });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const { id } = await ctx.params;
  return Response.json({ error: "Not implemented", id }, { status: 501 });
}
