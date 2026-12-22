"use client";
// Renders messages and their tool cards. The reply being streamed shows a status line (ChatView reads it aloud).
// Auto-scroll follows new text only while the user is at the bottom; scrolling up to read stops it.
// Messages sit in a centred column (about 70 characters a line); the scroll area stays full width.
// An empty chat shows suggestions: read-only questions, so they work in any approval mode.
import { useEffect, useRef } from "react";
import type { Decision } from "./ConfirmCard";
import { Markdown } from "./Markdown";
import { ToolCard, type ToolItem } from "./ToolCard";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "interrupted" | "awaiting_approval" | "streaming" | "cut_off"; // cut_off: browser only, never stored as a status
  tools?: ToolItem[];
};

type Props = {
  messages: ChatMessage[];
  busy: boolean; // a reply is streaming: approval buttons wait until it's done
  onDecide: (messageId: string, toolCallId: string, decision: Decision) => void;
  onSuggest: (text: string) => void;
  active?: { id: string; status: string }; // the message being streamed + its status line
};

const NEAR_BOTTOM_PX = 80;

const SUGGESTIONS = ["What's on my calendar this week?", "List my tasks", "What's due this week?", "Show my latest emails"];

export function MessageList({ messages, busy, onDecide, onSuggest, active }: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const countRef = useRef(messages.length);
  useEffect(() => {
    const added = messages.length > countRef.current; // the user just sent something: always show it
    countRef.current = messages.length;
    if (added || atBottomRef.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, active?.status]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-4">
        <h1 className="text-center text-2xl font-medium">How can I help today?</h1>
        <ul className="flex max-w-xl flex-wrap justify-center gap-2">
          {SUGGESTIONS.map((s) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => onSuggest(s)}
                className="min-h-11 rounded-full border border-line bg-surface px-4 text-sm hover:bg-hairline"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div
      onScroll={(e) => {
        const el = e.currentTarget;
        atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
      }}
      className="min-h-0 flex-1 overflow-y-auto"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
        {messages.map((m) => (
          <div
            key={m.id}
            className={
              m.role === "user"
                ? "max-w-[80%] self-end whitespace-pre-wrap rounded-2xl bg-hairline px-4 py-2"
                : "max-w-[80%] min-w-0 self-start"
            }
          >
            {m.tools?.map((t) => (
              <ToolCard key={t.id} {...t} busy={busy} onDecide={(decision) => onDecide(m.id, t.id, decision)} />
            ))}
            {m.role === "assistant" ? <Markdown text={m.content} /> : m.content}
            {active?.id === m.id && active.status && (
              <p aria-hidden className="mt-1 text-sm text-muted motion-safe:animate-pulse">
                {active.status}
              </p>
            )}
            {m.status === "interrupted" && <span className="text-xs text-muted">(stopped)</span>}
            {m.status === "cut_off" && <span className="text-xs text-muted">(cut off)</span>}
          </div>
        ))}
        <div ref={endRef} />
      </div>
    </div>
  );
}