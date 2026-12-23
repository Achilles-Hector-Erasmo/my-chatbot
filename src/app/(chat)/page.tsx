// "/" = new chat: the Today panel above an empty chat. The panel goes away with the first message.
// Only the panel waits for the session and Google; the rest of the page is ready at once.
import { Suspense } from "react";
import { ChatView } from "@/components/chat/ChatView";
import { TodayPanel, TodaySkeleton } from "@/components/today/TodayPanel";

export default function NewChatPage() {
  return (
    <ChatView
      initialMessages={[]}
      emptyState={
        <Suspense fallback={<TodaySkeleton />}>
          <TodayPanel />
        </Suspense>
      }
    />
  );
}
