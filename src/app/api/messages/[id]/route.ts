// GET /api/messages/[id] → one message as the chat shows it. The browser polls it for a reply that runs on the server (M1).
// 404 unless it belongs to the session user (FR-3).
import { z } from "zod";
import { toChatMessage } from "@/components/chat/saved";
import { getMessage } from "@/lib/db/queries";
import { getUser } from "@/lib/session";

export async function GET(_request: Request, ctx: RouteContext<"/api/messages/[id]">) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const found = z.uuid().safeParse(id).success ? await getMessage(user.id, id) : null;
  if (!found) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(toChatMessage(found.row, found.calls), { headers: { "cache-control": "no-store" } });
}
