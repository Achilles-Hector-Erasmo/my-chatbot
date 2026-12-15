"use client";
// Renders messages and their tool cards. The reply being streamed shows a status line (ChatView reads it aloud).
// Auto-scroll follows new text only while the user is at the bottom; scrolling up to read stops it.
import { useEffect, useRef } from "react";
import type { Decision } from "./ConfirmCard";
import { Markdown } from "./Markdown";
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
  active?: { id: string; status: string }; // the message being streamed + its status line
};

const NEAR_BOTTOM_PX = 80;

export function MessageList({ messages, busy, onDecide, active }: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const countRef = useRef(messages.length);
  useEffect(() => {
    const added = messages.length > countRef.current; // the user just sent something: always show it
    countRef.current = messages.length;
    if (added || atBottomRef.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, active?.status]);

  if (messages.length === 0) {
    return <div className="flex flex-1 items-center justify-center text-lg opacity-60">How can I help today?</div>;
  }

  return (
    <div
      onScroll={(e) => {
        const el = e.currentTarget;
        atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
      }}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
    >
      {messages.map((m) => (
        <div
          key={m.id}
          className={
            m.role === "user"
              ? "max-w-[80%] self-end whitespace-pre-wrap rounded-2xl bg-neutral-200 px-4 py-2 dark:bg-neutral-800"
              : "max-w-[80%] min-w-0 self-start"
          }
        >
          {m.tools?.map((t) => (
            <ToolCard key={t.id} {...t} busy={busy} onDecide={(decision) => onDecide(m.id, t.id, decision)} />
          ))}
          {m.role === "assistant" ? <Markdown text={m.content} /> : m.content}
          {active?.id === m.id && active.status && (
            <p aria-hidden className="mt-1 animate-pulse text-sm text-neutral-500">
              {active.status}
            </p>
          )}
          {m.status === "interrupted" && <span className="ml-2 text-xs opacity-60">(stopped)</span>}
        </div>
      ))}
      <div ref={endRef} />
    </div>
  );
}