"use client";
// Renders messages and their tool cards. aria-live so screen readers hear new replies (Accessibility NFR).
import { useEffect, useRef } from "react";
import type { Decision } from "./ConfirmCard";
import { ToolCard, type ToolItem } from "./ToolCard";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "interrupted" | "awaiting_approval" | "streaming";
  tools?: ToolItem[];
};

type Props = {
  messages: ChatMessage[];
  busy: boolean; // a reply is streaming: approval buttons wait until it's done
  onDecide: (messageId: string, toolCallId: string, decision: Decision) => void;
};

export function MessageList({ messages, busy, onDecide }: Props) {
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
          {m.tools?.map((t) => (
            <ToolCard key={t.id} {...t} busy={busy} onDecide={(decision) => onDecide(m.id, t.id, decision)} />
          ))}
          {m.content || (m.status === "streaming" ? "…" : "")}
          {m.status === "interrupted" && <span className="ml-2 text-xs opacity-60">(stopped)</span>}
        </div>
      ))}
      <div ref={endRef} />
    </div>
  );
}