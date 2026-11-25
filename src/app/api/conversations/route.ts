// GET /api/conversations → the signed-in user's conversations, newest first. Plan §5.1. Phase 2.
import { listConversations } from "@/lib/db/queries";
import { getUser } from "@/lib/session";

export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await listConversations(user.id));
}
