// "/c/[id]" = an existing conversation. params + session are runtime data → read inside <Suspense>.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ChatView } from "@/components/chat/ChatView";
import { toChatMessage } from "@/components/chat/saved";
import { activeLine } from "@/lib/branches";
import { getConversation, listMessages, listToolCalls } from "@/lib/db/queries";
import { requireUser } from "@/lib/session";

export default function ConversationPage(props: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<p className="p-4 text-muted">Loading conversation…</p>}>
      <Conversation params={props.params} />
    </Suspense>
  );
}

async function Conversation({ params }: { params: PageProps<"/c/[id]">["params"] }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const user = await requireUser();
  const convo = await getConversation(user.id, id);
  if (!convo) notFound(); // someone else's conversation looks exactly like a missing one (FR-3)

  const [rows, calls] = await Promise.all([listMessages(convo.id), listToolCalls(convo.id)]);
  return (
    <ChatView
      key={convo.id}
      conversationId={convo.id}
      initialMode={convo.approvalMode}
      initialMessages={activeLine(rows, convo.activeLeafId).map((r) => toChatMessage(r, calls))}
    />
  );
}
