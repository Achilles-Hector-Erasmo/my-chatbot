// "/c/[id]" = an existing conversation. params + session are runtime data → read inside <Suspense>.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ChatView } from "@/components/chat/ChatView";
import { getConversation, listMessages } from "@/lib/db/queries";
import { requireUser } from "@/lib/session";

export default function ConversationPage(props: PageProps<"/c/[id]">) {
  return (
    <Suspense fallback={<p className="p-4 opacity-60">Loading conversation…</p>}>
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

  const rows = await listMessages(convo.id);
  return (
    <ChatView
      key={convo.id}
      conversationId={convo.id}
      initialMessages={rows.map((r) => ({ id: r.id, role: r.role, content: r.content, status: r.status }))}
    />
  );
}