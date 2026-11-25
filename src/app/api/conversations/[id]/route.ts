// PATCH  /api/conversations/[id]  { title? } | { approvalMode? } → updated row   (Phase 4)
// DELETE /api/conversations/[id]  → 204 (cascades). Plan §5.1. Phase 2.
// Both: 404 unless the conversation belongs to the session user (FR-3).
import { z } from "zod";
import { deleteConversation } from "@/lib/db/queries";
import { getUser } from "@/lib/session";

export async function PATCH(_request: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const { id } = await ctx.params;
  return Response.json({ error: "Not implemented", id }, { status: 501 });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !(await deleteConversation(user.id, id))) {
    return Response.json({ error: "Not found", id }, { status: 404 });
  }
  return new Response(null, { status: 204 }); // messages + tool_calls go with it (ON DELETE CASCADE)
}
