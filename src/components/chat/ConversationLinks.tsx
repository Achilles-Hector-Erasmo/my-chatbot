"use client";
// Sidebar, browser half: re-reads GET /api/conversations after each chat turn, without remounting the open chat.
// Each row has a Delete button (FR-2): DELETE /api/conversations/[id]; its messages and tool calls go with it.
import Link from "next/link";
import { useEffect, useState } from "react";

const CHANGED = "conversations-changed";
export const notifyConversationsChanged = () => window.dispatchEvent(new Event(CHANGED));

type Item = { id: string; title: string };

export function ConversationLinks({ initialItems }: { initialItems: Item[] }) {
  const [items, setItems] = useState(initialItems);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    async function reload() {
      try {
        const res = await fetch("/api/conversations");
        if (res.ok) setItems(await res.json());
      } catch {} // offline: keep the current list
    }
    window.addEventListener(CHANGED, reload);
    return () => window.removeEventListener(CHANGED, reload);
  }, []);

  async function remove({ id, title }: Item) {
    if (!window.confirm(`Delete "${title}"? This can't be undone.`)) return;
    setDeleting(id);
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`); // 404: already gone (another tab)
      setItems((list) => list.filter((c) => c.id !== id));
      // The open chat is gone: start fresh with a full page load, same reason as NewChatButton.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load intended
      if (window.location.pathname === `/c/${id}`) window.location.assign("/");
    } catch {
      window.alert("Couldn't delete the conversation. Please try again.");
    } finally {
      setDeleting(null);
    }
  }

  if (items.length === 0) return <p className="flex-1 px-4 text-sm opacity-60">No conversations yet.</p>;

  return (
    <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2">
      {items.map((c) => (
        <div key={c.id} className="flex items-center rounded hover:bg-neutral-100 dark:hover:bg-neutral-900">
          <Link href={`/c/${c.id}`} className="min-w-0 flex-1 truncate px-2 py-1.5 text-sm">
            {c.title}
          </Link>
          <button
            type="button"
            onClick={() => remove(c)}
            disabled={deleting === c.id}
            aria-label={`Delete ${c.title}`}
            title="Delete"
            className="shrink-0 rounded px-2 py-1 text-sm opacity-40 hover:opacity-100 focus-visible:opacity-100 disabled:opacity-20"
          >
            🗑
          </button>
        </div>
      ))}
    </nav>
  );
}