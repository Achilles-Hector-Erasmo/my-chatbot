"use client";
// One conversation's client state: POST a request, apply its NDJSON events. Stop asks the server (stop.ts) and the stream then ends by itself.
// Two requests stream into a message: /api/chat (a new reply) and /api/tool-calls/[id] (a paused reply continues).
// Phase 4: the approval-mode picker sits bottom-left inside the message box. A new chat sends its mode with the first message.
// A failed reply shows an ErrorCard, also after a reload (C13); its Retry resends the same text without adding a second user bubble.
// Editing a question sends it again after the message before it: a new version, on screen instead of the old one (M2).
// ‹ 1/2 › loads another version from the server, which remembers the choice.
// A reply that runs on the server without a stream here (page reloaded, connection dropped) is polled instead (poll.ts, M1).
// While streaming, the reply shows its phase (Sending → Thinking → Running: tool → Writing); one sr-only region reads it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { ApprovalMode } from "@/lib/mcp/policy";
import { readEvents } from "@/lib/stream/parse";
import { isAlreadyAsked } from "@/lib/stream/retry";
import { Composer } from "./Composer";
import type { Decision } from "./ConfirmCard";
import { draftId, lastSavedId } from "./draft";
import { ErrorCard } from "./ErrorCard";
import { toolLabel } from "./labels";
import { notifyConversationsChanged } from "./ConversationLinks";
import { MessageList, type ChatMessage } from "./MessageList";
import { ModePicker } from "./ModePicker";
import { pollReply } from "./poll";
import { cutOffText, endWithoutDone, errorText, isAction, outcomeText, RUNNING_ELSEWHERE, statusText, STILL_WORKING_MS, type Phase } from "./status";
import { stopControl } from "./stop";
import type { ToolItem } from "./ToolCard";

type Props = {
  conversationId?: string;
  initialMessages: ChatMessage[];
  initialMode?: ApprovalMode;
  emptyState?: ReactNode; // shown until the first message: the Today panel, rendered on the server
};

const STOP_FAILED = "Couldn't stop the reply. Please try again.";

// The server skips approvals nobody decided on once a new message is sent (startTurn). Show the same.
const skipPending = (msg: ChatMessage): ChatMessage => ({
  ...msg,
  tools: msg.tools?.map((t) =>
    t.status === "pending_approval" ? { ...t, status: "failed", error: "Skipped: a new message was sent." } : t,
  ),
});

const lastQuestion = (messages: ChatMessage[]) => messages.findLast((m) => m.role === "user")?.content; // what a Retry sends again

/** The ErrorCard for a saved reply that was cut off. */
const savedFailure = (reply: ChatMessage | undefined, question?: string) =>
  reply?.cutOff ? { message: reply.cutOff, retryText: question } : null;

const isEmptyCutOff = (msg?: ChatMessage) => msg?.status === "cut_off" && !msg.content && !msg.tools?.length;

export function ChatView({ conversationId, initialMessages, initialMode = "ask", emptyState }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  const [streaming, setStreaming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; retryText?: string } | null>(() =>
    savedFailure(initialMessages.at(-1), lastQuestion(initialMessages)),
  );
  const [modelNote, setModelNote] = useState<string | null>(null); // "Switched to backup model (…)"
  const [convoId, setConvoId] = useState(conversationId);
  const [mode, setMode] = useState(initialMode);
  const [savingMode, setSavingMode] = useState(false);
  const stopRef = useRef<(() => void) | null>(null); // what the Stop button does right now
  const [active, setActive] = useState<{ id: string; phase: Phase } | null>(null); // the reply being streamed
  const [slow, setSlow] = useState(false); // no new phase for 10 s
  const [outcome, setOutcome] = useState(""); // screen readers: how the last reply ended
  const [switching, setSwitching] = useState(false); // another version is loading
  const [switches, setSwitches] = useState(0);
  const turns = useRef(0); // requests that stream a reply: a version that arrives after one began is too late
  const [stoppingId, setStoppingId] = useState<string | null>(null); // Stop was pressed for a polled reply
  const slowTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The last reply still runs on the server, but this page isn't the one streaming it: follow it until it ends.
  const last = messages.at(-1);
  const polledId = !streaming && last?.status === "streaming" ? last.id : null;
  const question = lastQuestion(messages);
  useEffect(() => {
    if (!polledId) return;
    return pollReply(polledId, (reply) => {
      setMessages((m) =>
        m.map((msg) => {
          if (msg.id !== polledId) return msg;
          if (!reply) return { ...msg, status: "cut_off" };
          if (reply.status !== "streaming") return reply;
          // New tool calls are saved when the turn ends or pauses. Until then, keep the cards this page already shows.
          const saved = reply.tools ?? [];
          const unsaved = (msg.tools ?? []).filter((t) => !saved.some((s) => s.id === t.id));
          return { ...reply, tools: [...saved, ...unsaved] };
        }),
      );
      if (!reply || reply.status === "streaming") return;
      setOutcome(outcomeText(reply.status));
      setFailure(savedFailure(reply, question));
      notifyConversationsChanged();
    });
  }, [polledId, question]);

  function stopPolled(id: string) {
    setNotice(null);
    setStoppingId(id);
    const stop = stopControl(() => {
      setStoppingId(null);
      setNotice(STOP_FAILED);
    });
    stop.known(id);
    stop.press(); // the next poll shows how the reply ended
  }

  /** Moves the streamed reply to a new phase (null = done) and restarts the 10 s "still working" timer. */
  function enter(id: string, phase: Phase | null) {
    clearTimeout(slowTimer.current);
    setSlow(false);
    setActive(phase && { id, phase });
    if (phase && phase.kind !== "writing") slowTimer.current = setTimeout(() => setSlow(true), STILL_WORKING_MS);
  }

  /** POSTs to url and applies the streamed events to one assistant message: targetId.
   *  retryText: the message to resend if this fails (only /api/chat; an approval can't be decided twice). */
  async function stream(url: string, body: Record<string, unknown>, targetId: string, retryText?: string) {
    const stop = stopControl(() => {
      if (settled) return; // the reply ended meanwhile
      setNotice(STOP_FAILED);
      to({ kind: "thinking" }); // the next text sets it back to "Writing…"
    });
    stopRef.current = () => {
      enter(targetId, { kind: "stopping" });
      stop.press();
    };
    turns.current++;
    setNotice(null);
    setFailure(null);
    setModelNote(null);
    setOutcome("");
    setStreaming(true);
    enter(targetId, { kind: "sending" });
    let settled = false;
    let replyId: string | undefined; // the reply's id in the database
    let started = false; // the server answered and the stream began: ending without "done" now means cut off
    let actionStarted = false; // a tool that changes something began: a Retry could do it twice
    let writing = false; // text-delta arrives per chunk: only the first one changes the phase
    const to = (phase: Phase) => {
      if (stop.pressed) return; // keep showing "Stopping…"
      writing = phase.kind === "writing";
      enter(targetId, phase);
    };

    const update = (change: (target: ChatMessage) => ChatMessage) =>
      setMessages((m) => m.map((msg) => (msg.id === targetId ? change(msg) : msg)));

    const updateTool = (id: string, patch: Partial<ToolItem>) =>
      update((t) => ({ ...t, tools: t.tools?.map((tool) => (tool.id === id ? { ...tool, ...patch } : tool)) }));

    // Finish the message, or remove it if the server never began a reply. Tools still running were stopped (Stop) or cut off.
    const settle = (patch: Partial<ChatMessage>) => {
      settled = true;
      const unfinished = endWithoutDone(started, stop.pressed).toolError;
      setMessages((m) =>
        m.flatMap((msg) => {
          if (msg.id !== targetId) return [msg];
          if (!started && !msg.content && !msg.tools?.length) return [];
          const tools = msg.tools?.map((t) => (t.status === "running" ? { ...t, status: "failed" as const, error: unfinished } : t));
          return [{ ...msg, ...patch, tools }];
        }),
      );
    };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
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
      started = true;
      to({ kind: "thinking" });

      for await (const event of readEvents(res)) {
        switch (event.type) {
          case "start":
            replyId = event.messageId;
            stop.known(replyId);
            if (event.question) nameQuestion(event.question);
            break;
          case "conversation":
            setConvoId(event.id);
            // URL updates without a reload (skipped if the user already moved to another page)
            if (window.location.pathname === "/") window.history.replaceState(null, "", `/c/${event.id}`);
            notifyConversationsChanged();
            break;
          case "text-delta":
            if (!writing) to({ kind: "writing" });
            update((t) => ({ ...t, content: t.content + event.delta }));
            break;
          case "tool-start": // a new call, or an approved card that now runs
            to({ kind: "running", label: toolLabel(event.tool) });
            if (isAction(event.tool)) actionStarted = true;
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
                  display: event.display, // the item it changes; stays unless a result card replaces it
                  approval: { risk: event.risk, summary: event.summary, input: event.input },
                },
              ],
            }));
            break;
          case "tool-result":
            updateTool(event.toolCallId, { status: "succeeded", display: event.display });
            to({ kind: "thinking" }); // the model reads the result next
            break;
          case "tool-error":
            updateTool(event.toolCallId, { status: "failed", error: event.message });
            to({ kind: "thinking" });
            break;
          case "reconnect-google":
            setNotice("Google access expired. Sign out and sign in again to use Calendar, Gmail and Tasks.");
            break;
          case "model-waiting":
            to({ kind: "waiting" });
            break;
          case "model-fallback":
            setModelNote(`Switched to backup model (${event.to}).`);
            break;
          case "error":
            setFailure({ message: errorText(event.message, actionStarted), retryText: event.retryable ? retryText : undefined });
            break;
          case "done":
            settle({ id: event.messageId, status: event.status });
            setOutcome(outcomeText(event.status));
            // Keep the server's own "error" message if one arrived.
            if (event.status === "cut_off") setFailure((f) => f ?? { message: cutOffText(!!retryText, actionStarted), retryText });
            break;
        }
      }
    } catch (e) {
      // Before the stream began, show the request's own error. Mid-stream, the browser's message ("network error")
      // says little: finally shows the cut-off text instead.
      if (!stop.pressed && !started) setFailure({ message: e instanceof Error ? e.message : "Something went wrong.", retryText });
    } finally {
      if (!settled && replyId) {
        // The connection dropped, but the reply runs on: poll it from here. If the server died, polling finds that out.
        update((t) => ({ ...t, id: replyId!, status: "streaming" }));
      } else if (!settled) {
        // No "done" and nobody pressed Stop: the server hit its time limit or the connection dropped.
        const end = endWithoutDone(started, stop.pressed);
        settle({ status: end.status });
        // Keep the server's own "error" message if one arrived; otherwise say it was cut off.
        if (end.status === "cut_off") setFailure((f) => f ?? { message: cutOffText(!!retryText, actionStarted), retryText });
      }
      enter(targetId, null);
      setStreaming(false);
      stopRef.current = null;
      notifyConversationsChanged(); // newest conversation moves to the top of the sidebar
    }
  }

  /** The server saved the last question: it gets its real id, and its versions if there are more. */
  function nameQuestion({ id, versions }: { id: string; versions: string[] }) {
    setMessages((m) => {
      const at = m.findLastIndex((msg) => msg.role === "user");
      return m.map((msg, i) => (i === at ? { ...msg, id, versions: versions.length > 1 ? versions : undefined } : msg));
    });
  }

  /** before: the messages that the new question follows. An edit leaves out the old question and everything after it. */
  function send(text: string, retry = false, before = messages) {
    const replyId = draftId();
    setMessages([
      // Retry: an empty reply is replaced, here and in the database (startTurn).
      ...(retry && isEmptyCutOff(before.at(-1)) ? before.slice(0, -1) : before).map(skipPending),
      // A cut-off reply with text or tools stays visible: it may be worth reading, and its tools may have run.
      // The question isn't shown twice, and the server doesn't save it twice.
      ...(retry && isAlreadyAsked(before, text)
        ? []
        : [{ id: draftId(), role: "user" as const, content: text, status: "complete" as const }]),
      { id: replyId, role: "assistant", content: "", status: "streaming" },
    ]);
    // approvalMode only counts when this message creates the chat; afterwards changeMode() saves it.
    const confirmAllowAll = mode === "allow_all" ? true : undefined;
    // parentId: Gemini reads what is on screen here, also if another tab went on with this chat.
    const parentId = convoId ? lastSavedId(before) : undefined;
    const body = { conversationId: convoId, parentId, text, approvalMode: mode, confirmAllowAll, retry: retry || undefined };
    return stream("/api/chat", body, replyId, text);
  }

  function editQuestion(id: string, text: string) {
    return send(text, false, messages.slice(0, messages.findIndex((m) => m.id === id)));
  }

  async function showVersion(messageId: string) {
    const turn = turns.current;
    setNotice(null);
    setSwitching(true);
    try {
      const res = await fetch(`/api/conversations/${convoId}/version`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messageId }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(res.status === 409 ? data?.error : `Couldn't show the other version (${res.status}).`);
      if (turn !== turns.current) return; // a message was sent meanwhile: that one is on screen
      const shown: ChatMessage[] = data.messages;
      const versions = shown.find((m) => m.id === messageId)?.versions ?? [];
      setMessages(shown);
      setSwitches((n) => n + 1);
      setFailure(savedFailure(shown.at(-1), lastQuestion(shown)));
      setModelNote(null);
      setOutcome(`Version ${versions.indexOf(messageId) + 1} of ${versions.length}.`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Couldn't show the other version.");
    } finally {
      setSwitching(false);
    }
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
  const stoppingPolled = polledId !== null && stoppingId === polledId;
  const polledStatus = stoppingPolled ? statusText({ kind: "stopping" }, false) : RUNNING_ELSEWHERE;
  const status = active ? statusText(active.phase, slow) : polledId ? polledStatus : "";
  const activeId = active?.id ?? polledId;
  const busy = streaming || polledId !== null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MessageList
        messages={messages}
        busy={busy || switching}
        onDecide={decide}
        onSuggest={send}
        onEdit={editQuestion}
        onShowVersion={showVersion}
        switches={switches}
        emptyState={emptyState}
        active={activeId ? { id: activeId, status } : undefined}
      />
      {/* The one live region: screen readers hear the status, not every streamed word. */}
      <p role="status" className="sr-only">
        {status || outcome}
      </p>
      {/* Notices sit in the same centred column as the messages and the message box */}
      <div className="mx-auto w-full max-w-3xl px-4">
        {failure && (
          <ErrorCard message={failure.message} onRetry={retryText ? () => send(retryText, true) : undefined} />
        )}
        {modelNote && (
          <p role="status" className="pb-1 text-xs text-muted">
            {modelNote}
          </p>
        )}
        {notice && (
          <p role="status" className="pb-1 text-sm text-warn">
            {notice}
          </p>
        )}
      </div>
      <Composer
        streaming={busy}
        onSend={send}
        stopping={active?.phase.kind === "stopping" || stoppingPolled}
        onStop={() => (polledId ? stopPolled(polledId) : stopRef.current?.())}
        // A new chat has no id until the server answers, so a mode picked in between couldn't be saved.
        leading={<ModePicker mode={mode} disabled={savingMode || (streaming && !convoId)} onChange={changeMode} />}
      />
    </div>
  );
}