// POST /api/conversations/[id]/version  { messageId } → { messages }. Shows another version of a question (M2).
// messageId: the question to show. The choice is saved, so a reload shows the same version. Gemini isn't asked anything.
// 404: not this user's chat. 409: a reply is still running in it, or it has no such question.
import { z } from "zod";
import { toChatMessages } from "@/components/chat/saved";
import { getConversation, listToolCalls, showVersion } from "@/lib/db/queries";
import { getUser } from "@/lib/session";
import { REFUSED } from "@/lib/stream/refused";

const Body = z.object({ messageId: z.uuid() });

export async function POST(request: Request, ctx: RouteContext<"/api/conversations/[id]/version">) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });

  const { id } = await ctx.params;
  const convo = z.uuid().safeParse(id).success ? await getConversation(user.id, id) : null;
  if (!convo) return Response.json({ error: "Not found" }, { status: 404 });

  const shown = await showVersion(convo.id, parsed.data.messageId);
  if (typeof shown === "string") return Response.json({ error: REFUSED[shown] }, { status: 409 });
  return Response.json({ messages: toChatMessages(shown.rows, await listToolCalls(convo.id), shown.activeLeafId) });
}
