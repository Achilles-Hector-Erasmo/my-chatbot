// "/" = new chat (empty state + Composer). Phase 2.
import { ChatView } from "@/components/chat/ChatView";

export default function NewChatPage() {
  return <ChatView initialMessages={[]} />;
}
