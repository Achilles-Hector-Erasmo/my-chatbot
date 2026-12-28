// "/c/[id]" = an existing conversation. params + session are runtime data → read inside <Suspense>.
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ChatView } from "@/components/chat/ChatView";
import { savedToolState } from "@/components/chat/labels";
import type { ToolItem } from "@/components/chat/ToolCard";
import { getConversation, listMessages, listToolCalls } from "@/lib/db/queries";
import { summarizeCall } from "@/lib/mcp/display";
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
      initialMessages={rows.map((r) => ({
        id: r.id,
        role: r.role,
        content: r.content,
        status: r.status,
        tools: calls.filter((c) => c.messageId === r.id).map(toToolItem),
      }))}
    />
  );
}

type ToolCallRow = Awaited<ReturnType<typeof listToolCalls>>[number];

/** A saved tool call → what the card shows. A call still waiting for approval gets its Approve / Reject card back. */
function toToolItem({ id, tool, input, risk, status, display, error }: ToolCallRow): ToolItem {
  if (status === "pending_approval" && risk !== "read_only") {
    const summary = summarizeCall(tool, input as Record<string, unknown>, display);
    return { id, tool, status, display, approval: { risk, summary, input } };
  }
  return { id, tool, display, ...savedToolState(status, error) }; // "running" here shows as cut off (C8)
}