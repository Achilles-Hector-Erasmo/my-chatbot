"use client";
// Renders messages (tool cards arrive in Phase 3). aria-live so screen readers hear new replies (Accessibility NFR).
import { useEffect, useRef } from "react";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "interrupted" | "awaiting_approval" | "streaming";
};

export function MessageList({ messages }: { messages: ChatMessage[] }) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  if (messages.length === 0) {
    return <div className="flex flex-1 items-center justify-center text-lg opacity-60">How can I help today?</div>;
  }

  return (
    <div aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
      {messages.map((m) => (
        <div
          key={m.id}
          className={
            m.role === "user"
              ? "max-w-[80%] self-end whitespace-pre-wrap rounded-2xl bg-neutral-200 px-4 py-2 dark:bg-neutral-800"
              : "max-w-[80%] self-start whitespace-pre-wrap"
          }
        >
          {m.content || (m.status === "streaming" ? "…" : "")}
          {m.status === "interrupted" && <span className="ml-2 text-xs opacity-60">(stopped)</span>}
        </div>
      ))}
      <div ref={endRef} />
    </div>
  );
}