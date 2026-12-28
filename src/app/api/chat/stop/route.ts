// POST /api/chat/stop  { messageId } → 204. Asks the server to end a running reply (M1).
// The turn sees it at its next heartbeat, within about a second, and saves what it has.
// 404: not this user's reply, or it already ended.
import { z } from "zod";
import { requestStop } from "@/lib/db/queries";
import { getUser } from "@/lib/session";

const Body = z.object({ messageId: z.uuid() });

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: z.prettifyError(parsed.error) }, { status: 400 });

  if (!(await requestStop(user.id, parsed.data.messageId))) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(null, { status: 204 });
}
