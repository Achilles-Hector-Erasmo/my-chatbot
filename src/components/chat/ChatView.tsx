"use client";
// One conversation's client state: POST a request, apply its NDJSON events, Stop = abort the fetch.
// Two requests stream into a message: /api/chat (a new reply) and /api/tool-calls/[id] (a paused reply continues).
// Phase 4: the approval-mode dropdown under the message box. A new chat sends its mode with the first message.
// A failed reply shows an ErrorCard; its Retry resends the same text without adding a second user bubble.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ApprovalMode } from "@/lib/mcp/policy";
import { readEvents } from "@/lib/stream/parse";
import { isRepeatOf } from "@/lib/stream/retry";
import { Composer } from "./Composer";
import type { Decision } from "./ConfirmCard";
import { ErrorCard } from "./ErrorCard";
import { notifyConversationsChanged } from "./ConversationLinks";
import { MessageList, type ChatMessage } from "./MessageList";
import { ModePicker } from "./ModePicker";
import type { ToolItem } from "./ToolCard";

type Props = { conversationId?: string; initialMessages: ChatMessage[]; initialMode?: ApprovalMode };

// The server skips approvals nobody decided on once a new message is sent (expirePendingToolCalls). Show the same.
const skipPending = (msg: ChatMessage): ChatMessage => ({
  ...msg,
  tools: msg.tools?.map((t) =>
    t.status === "pending_approval" ? { ...t, status: "failed", error: "Skipped: a new message was sent." } : t,
  ),
});

export function ChatView({ conversationId, initialMessages, initialMode = "ask" }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  const [streaming, setStreaming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; retryText?: string } | null>(null);
  const [modelNote, setModelNote] = useState<string | null>(null); // "Switched to backup model (…)"
  const [convoId, setConvoId] = useState(conversationId);
  const [mode, setMode] = useState(initialMode);
  const [savingMode, setSavingMode] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  /** POSTs to url and applies the streamed events to one assistant message: targetId.
   *  retryText: the message to resend if this fails (only /api/chat; an approval can't be decided twice). */
  async function stream(url: string, body: Record<string, unknown>, targetId: string, retryText?: string) {
    const controller = new AbortController();
    abortRef.current = controller;
    setNotice(null);
    setFailure(null);
    setModelNote(null);
    setStreaming(true);
    let settled = false;

    const update = (change: (target: ChatMessage) => ChatMessage) =>
      setMessages((m) => m.map((msg) => (msg.id === targetId ? change(msg) : msg)));

    const updateTool = (id: string, patch: Partial<ToolItem>) =>
      update((t) => ({ ...t, tools: t.tools?.map((tool) => (tool.id === id ? { ...tool, ...patch } : tool)) }));

    // Finish the message, or remove it if nothing ever arrived. Tools still running were cut off.
    const settle = (patch: Partial<ChatMessage>) => {
      settled = true;
      setMessages((m) =>
        m.flatMap((msg) => {
          if (msg.id !== targetId) return [msg];
          if (!msg.content && !msg.tools?.length) return [];
          const tools = msg.tools?.map((t) => (t.status === "running" ? { ...t, status: "failed" as const, error: "Stopped." } : t));
          return [{ ...msg, ...patch, tools }];
        }),
      );
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ ...body, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      if (res.status === 401) {
        setNotice("Your session expired. Please sign in again.");
        router.push("/sign-in");
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `Request failed (${res.status})`);
      }

      for await (const event of readEvents(res)) {
        switch (event.type) {
          case "conversation":
            setConvoId(event.id);
            // URL updates without a reload (skipped if the user already moved to another page)
            if (window.location.pathname === "/") window.history.replaceState(null, "", `/c/${event.id}`);
            notifyConversationsChanged();
            break;
          case "text-delta":
            update((t) => ({ ...t, content: t.content + event.delta }));
            break;
          case "tool-start": // a new call, or an approved card that now runs
            update((t) => ({
              ...t,
              tools: t.tools?.some((tool) => tool.id === event.toolCallId)
                ? t.tools.map((tool) => (tool.id === event.toolCallId ? { ...tool, status: "running" } : tool))
                : [...(t.tools ?? []), { id: event.toolCallId, tool: event.tool, status: "running", display: null }],
            }));
            break;
          case "approval-required":
            update((t) => ({
              ...t,
              tools: [
                ...(t.tools ?? []),
                {
                  id: event.toolCallId,
                  tool: event.tool,
                  status: "pending_approval",
                  display: null,
                  approval: { risk: event.risk, summary: event.summary, input: event.input },
                },
              ],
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
            setModelNote(`Switched to backup model (${event.to}).`);
            break;
          case "error":
            setFailure({ message: event.message, retryText: event.retryable ? retryText : undefined });
            break;
          case "done":
            settle({ id: event.messageId, status: event.status });
            break;
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) setFailure({ message: e instanceof Error ? e.message : "Something went wrong.", retryText });
    } finally {
      if (!settled) settle({ status: "interrupted" });
      setStreaming(false);
      abortRef.current = null;
      notifyConversationsChanged(); // newest conversation moves to the top of the sidebar
    }
  }

  function send(text: string, retry = false) {
    const draftId = `draft-${Date.now()}`;
    setMessages((m): ChatMessage[] => [
      ...m.map(skipPending),
      // On Retry the failed message is still the last bubble: don't show it twice (the server skips it the same way).
      ...(retry && isRepeatOf(m.at(-1), text)
        ? []
        : [{ id: crypto.randomUUID(), role: "user" as const, content: text, status: "complete" as const }]),
      { id: draftId, role: "assistant", content: "", status: "streaming" },
    ]);
    // approvalMode only counts when this message creates the chat; afterwards changeMode() saves it.
    const confirmAllowAll = mode === "allow_all" ? true : undefined;
    const body = { conversationId: convoId, text, approvalMode: mode, confirmAllowAll, retry: retry || undefined };
    return stream("/api/chat", body, draftId, text);
  }

  async function changeMode(next: ApprovalMode) {
    if (!convoId) {
      setMode(next); // no chat yet: the mode goes along with the first message
      return;
    }
    setSavingMode(true);
    try {
      const res = await fetch(`/api/conversations/${convoId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ approvalMode: next, confirmAllowAll: next === "allow_all" ? true : undefined }),
      });
      if (!res.ok) throw new Error(`Couldn't change the approval mode (${res.status}).`);
      setMode(next);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Couldn't change the approval mode.");
    } finally {
      setSavingMode(false);
    }
  }

  function decide(messageId: string, toolCallId: string, decision: Decision) {
    return stream(`/api/tool-calls/${toolCallId}`, { decision }, messageId);
  }

  const retryText = failure?.retryText;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MessageList messages={messages} busy={streaming} onDecide={decide} />
      {failure && (
        <ErrorCard message={failure.message} onRetry={retryText ? () => send(retryText, true) : undefined} />
      )}
      {modelNote && (
        <p role="status" className="px-4 pb-1 text-xs text-neutral-500">
          {modelNote}
        </p>
      )}
      {notice && (
        <p role="status" className="px-4 pb-1 text-sm text-amber-600">
          {notice}
        </p>
      )}
      <Composer streaming={streaming} onSend={send} onStop={() => abortRef.current?.abort()} />
      <div className="flex justify-end px-4 pb-2">
        <ModePicker mode={mode} disabled={savingMode} onChange={changeMode} />
      </div>
    </div>
  );
}