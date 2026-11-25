"use client";
// One conversation's client state: POST /api/chat, apply NDJSON events, Stop = abort the fetch.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { readEvents } from "@/lib/stream/parse";
import { Composer } from "./Composer";
import { notifyConversationsChanged } from "./ConversationLinks";
import { MessageList, type ChatMessage } from "./MessageList";
import type { ToolItem } from "./ToolCard";

type Props = { conversationId?: string; initialMessages: ChatMessage[] };

export function ChatView({ conversationId, initialMessages }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  const [streaming, setStreaming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const conversationRef = useRef(conversationId);
  const abortRef = useRef<AbortController | null>(null);

  async function send(text: string) {
    const draftId = `draft-${Date.now()}`;
    const controller = new AbortController();
    abortRef.current = controller;
    setNotice(null);
    setStreaming(true);
    setMessages((m) => [
      ...m,
      { id: crypto.randomUUID(), role: "user", content: text, status: "complete" },
      { id: draftId, role: "assistant", content: "", status: "streaming" },
    ]);

    const updateDraft = (change: (draft: ChatMessage) => ChatMessage) =>
      setMessages((m) => m.map((msg) => (msg.id === draftId ? change(msg) : msg)));

    const updateTool = (id: string, patch: Partial<ToolItem>) =>
      updateDraft((d) => ({ ...d, tools: d.tools?.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));

    // Finish the draft bubble, or remove it if nothing ever arrived. Tools still running were cut off.
    const settle = (patch: Partial<ChatMessage>) =>
      setMessages((m) =>
        m.flatMap((msg) => {
          if (msg.id !== draftId) return [msg];
          if (!msg.content && !msg.tools?.length) return [];
          const tools = msg.tools?.map((t) => (t.status === "running" ? { ...t, status: "failed" as const, error: "Stopped." } : t));
          return [{ ...msg, ...patch, tools }];
        }),
      );

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: conversationRef.current,
          text,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      if (res.status === 401) {
        setNotice("Your session expired. Please sign in again.");
        router.push("/sign-in");
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ?? `Request failed (${res.status})`);
      }

      for await (const event of readEvents(res)) {
        switch (event.type) {
          case "conversation":
            conversationRef.current = event.id;
            // URL updates without a reload (skipped if the user already moved to another page)
            if (window.location.pathname === "/") window.history.replaceState(null, "", `/c/${event.id}`);
            notifyConversationsChanged();
            break;
          case "text-delta":
            updateDraft((d) => ({ ...d, content: d.content + event.delta }));
            break;
          case "tool-start":
            updateDraft((d) => ({
              ...d,
              tools: [...(d.tools ?? []), { id: event.toolCallId, tool: event.tool, status: "running", display: null }],
            }));
            break;
          case "tool-result":
            updateTool(event.toolCallId, { status: "succeeded", display: event.display });
            break;
          case "tool-error":
            updateTool(event.toolCallId, { status: "failed", error: event.message });
            break;
          case "reconnect-google":
            setNotice("Google access expired. Sign out and sign in again to use Calendar, Gmail and Tasks.");
            break;
          case "model-fallback":
            setNotice(`The primary model was busy, so ${event.to} answered.`);
            break;
          case "error":
            setNotice(event.message);
            break;
          case "done":
            settle({ id: event.messageId, status: event.status });
            break;
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) setNotice(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      settle({ status: "interrupted" }); // no-op if "done" already settled it
      setStreaming(false);
      abortRef.current = null;
      notifyConversationsChanged(); // newest conversation moves to the top of the sidebar
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MessageList messages={messages} />
      {notice && (
        <p role="status" className="px-4 pb-1 text-sm text-amber-600">
          {notice}
        </p>
      )}
      <Composer streaming={streaming} onSend={send} onStop={() => abortRef.current?.abort()} />
    </div>
  );
}