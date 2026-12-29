// Follows a reply that runs on the server while this page has no stream for it: after a reload, a closed tab, or a
// dropped connection (M1). Asks every 2 s, only while the tab is visible, and at once when it becomes visible again.
import type { ChatMessage } from "./MessageList";

const EVERY_MS = 2_000;

type Tab = { visible: () => boolean; onChange: (listener: () => void) => () => void };

const browserTab: Tab = {
  visible: () => document.visibilityState === "visible",
  onChange: (listener) => {
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
};

/** null = the message is gone (its chat was deleted, or a Retry replaced it). */
async function fetchReply(id: string): Promise<ChatMessage | null> {
  const res = await fetch(`/api/messages/${id}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Calls onReply with each answer until the reply is no longer "streaming". Returns a function that stops asking. */
export function pollReply(id: string, onReply: (reply: ChatMessage | null) => void, get = fetchReply, tab = browserTab) {
  let over = false;
  let busy = false;

  async function check() {
    if (over || busy || !tab.visible()) return;
    busy = true;
    try {
      const reply = await get(id);
      if (over) return;
      if (reply?.status !== "streaming") end();
      onReply(reply);
    } catch {
      // offline or a server error: ask again in 2 s
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(check, EVERY_MS);
  const unlisten = tab.onChange(check);
  function end() {
    over = true;
    clearInterval(timer);
    unlisten();
  }
  void check();
  return end;
}
