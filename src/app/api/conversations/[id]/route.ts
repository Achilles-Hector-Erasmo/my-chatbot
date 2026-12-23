// PATCH  /api/conversations/[id]  { title? , approvalMode?, confirmAllowAll? } → updated row. Plan §5.1. Phase 4.
// DELETE /api/conversations/[id]  → 204 (cascades). Plan §5.1. Phase 2.
// Both: 404 unless the conversation belongs to the session user (FR-3).
import { z } from "zod";
import { deleteConversation, updateConversation } from "@/lib/db/queries";
import { approvalMode } from "@/lib/db/schema";
import { getUser } from "@/lib/session";
import { cleanTitle, EMPTY_TITLE } from "@/lib/title";

const Patch = z
  .object({
    title: z.string().optional(), // cleaned below by cleanTitle
    approvalMode: z.enum(approvalMode.enumValues).optional(),
    confirmAllowAll: z.literal(true).optional(), // the UI sends it only after the warning dialog
  })
  .refine((b) => b.title !== undefined || b.approvalMode !== undefined, "Send a title or an approvalMode.")
  .refine((b) => b.approvalMode !== "allow_all" || b.confirmAllowAll, "allow_all needs confirmAllowAll: true.");

export async function PATCH(request: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Patch.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });
  const { title: rawTitle, approvalMode: mode } = parsed.data;
  const title = rawTitle === undefined ? undefined : cleanTitle(rawTitle);
  if (title === null) return Response.json({ error: EMPTY_TITLE }, { status: 400 });

  // Waiting cards keep needing a decision; the new mode applies from the next tool call on (plan §5.3 step 8).
  const { id } = await ctx.params;
  const row = z.uuid().safeParse(id).success ? await updateConversation(user.id, id, { title, approvalMode: mode }) : null;
  if (!row) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(row);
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