"use client";
// Sidebar, browser half: re-reads GET /api/conversations after each chat turn, without remounting the open chat.
import Link from "next/link";
import { useEffect, useState } from "react";

const CHANGED = "conversations-changed";
export const notifyConversationsChanged = () => window.dispatchEvent(new Event(CHANGED));

type Item = { id: string; title: string };

export function ConversationLinks({ initialItems }: { initialItems: Item[] }) {
  const [items, setItems] = useState(initialItems);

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

  if (items.length === 0) return <p className="flex-1 px-4 text-sm opacity-60">No conversations yet.</p>;

  return (
    <nav aria-label="Conversation history" className="flex-1 overflow-y-auto px-2">
      {items.map((c) => (
        <Link
          key={c.id}
          href={`/c/${c.id}`}
          className="block truncate rounded px-2 py-1.5 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-900"
        >
          {c.title}
        </Link>
      ))}
    </nav>
  );
}