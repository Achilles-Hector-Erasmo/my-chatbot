// Sidebar, server half: first load from the database (rendered inside <Suspense> in the layout).
import { listConversations } from "@/lib/db/queries";
import { requireUser } from "@/lib/session";
import { ConversationLinks } from "./ConversationLinks";

export async function ConversationList() {
  const user = await requireUser();
  const items = await listConversations(user.id);
  return <ConversationLinks initialItems={items.map(({ id, title }) => ({ id, title }))} />;
}