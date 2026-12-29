"use client";
// Renders messages and their tool cards. The reply being streamed shows a status line (ChatView reads it aloud).
// Auto-scroll follows new text only while the user is at the bottom; scrolling up to read stops it.
// Messages sit in a centred column (about 70 characters a line); the scroll area stays full width.
// An empty chat shows emptyState (the Today panel) and two suggestions: read-only questions, so they work in any approval mode.
import { useEffect, useRef, type ReactNode } from "react";
import type { Decision } from "./ConfirmCard";
import { Markdown } from "./Markdown";
import { mayHaveActed } from "./status";
import { ToolCard, type ToolItem } from "./ToolCard";
import { UserMessage } from "./UserMessage";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "interrupted" | "awaiting_approval" | "streaming" | "cut_off"; // cut_off: browser only, never stored as a status
  tools?: ToolItem[];
  versions?: string[]; // only a question that was edited: the ids of all its versions, oldest first
  cutOff?: string; // only from the database: why a cut-off reply ended, for the error with Retry
};

type Props = {
  messages: ChatMessage[];
  busy: boolean; // a reply is streaming, or another version is loading: approval buttons wait until it's done
  onDecide: (messageId: string, toolCallId: string, decision: Decision) => void;
  onSuggest: (text: string) => void;
  onEdit: (messageId: string, text: string) => void; // a new version of this question
  onShowVersion: (messageId: string) => void;
  switches: number; // how often another version was put on screen
  active?: { id: string; status: string }; // the message being streamed + its status line
  emptyState?: ReactNode;
};

const NEAR_BOTTOM_PX = 80;

const SUGGESTIONS = ["List my tasks", "What's on my calendar this week?"];

export function MessageList({ messages, busy, onDecide, onSuggest, onEdit, onShowVersion, switches, active, emptyState }: Props) {
  const endRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const countRef = useRef(messages.length);
  const switchesRef = useRef(switches);
  useEffect(() => {
    if (switches !== switchesRef.current) {
      switchesRef.current = switches;
      countRef.current = messages.length;
      return; // another version: the question stays where it is, so the arrows stay under the pointer
    }
    const changed = messages.length !== countRef.current; // the user just sent or edited something: always show it
    countRef.current = messages.length;
    if (changed || atBottomRef.current) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, active?.status, switches]);

  if (messages.length === 0) {
    return (
      // Only the panel scrolls. The suggestions stay above the message box, so nothing moves when the panel loads.
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:pt-12">
            <h1 className="text-center text-2xl font-medium">How can I help today?</h1>
            {emptyState}
          </div>
        </div>
        <ul className="flex shrink-0 flex-wrap justify-center gap-2 px-4 py-2">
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
        {messages.map((m, i) =>
          m.role === "user" ? (
            <UserMessage
              key={m.versions?.[0] ?? m.id} // the same for every version, so the pressed arrow keeps the focus
              id={m.id}
              text={m.content}
              versions={m.versions}
              busy={busy}
              acted={mayHaveActed(messages.slice(i).flatMap((later) => later.tools ?? []))}
              onEdit={(text) => onEdit(m.id, text)}
              onShowVersion={onShowVersion}
            />
          ) : (
            <div key={m.id} className="max-w-[80%] min-w-0 self-start">
              {m.tools?.map((t) => (
                <ToolCard key={t.id} {...t} busy={busy} onDecide={(decision) => onDecide(m.id, t.id, decision)} />
              ))}
              <Markdown text={m.content} />
              {active?.id === m.id && active.status && (
                <p aria-hidden className="mt-1 text-sm text-muted motion-safe:animate-pulse">
                  {active.status}
                </p>
              )}
              {m.status === "interrupted" && <span className="text-xs text-muted">(stopped)</span>}
              {m.status === "cut_off" && <span className="text-xs text-muted">(cut off)</span>}
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}