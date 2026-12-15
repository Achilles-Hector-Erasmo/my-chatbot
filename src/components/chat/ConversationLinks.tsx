"use client";
// Sidebar, browser half: re-reads GET /api/conversations after each chat turn, without remounting the open chat.
// Each row has a Delete button (FR-2): DELETE /api/conversations/[id]; its messages and tool calls go with it.
// The open chat is highlighted. Mouse: the trash shows on hover or focus. Touch: always shown, 44 px.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { TrashIcon } from "@/components/ui/icons";

const CHANGED = "conversations-changed";
export const notifyConversationsChanged = () => window.dispatchEvent(new Event(CHANGED));

type Item = { id: string; title: string };

// Phones: picking a chat closes the drawer (the sidebar is a native popover). Desktop: it is never "open", so nothing happens.
function closeDrawer() {
  const sidebar = document.getElementById("sidebar");
  if (sidebar?.matches(":popover-open")) sidebar.hidePopover();
}

export function ConversationLinks({ initialItems }: { initialItems: Item[] }) {
  const pathname = usePathname();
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

  if (items.length === 0) return <p className="flex-1 px-4 py-2 text-sm text-muted">Your chats will show up here.</p>;

  return (
    <nav aria-label="Conversation history" className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
      <ul>
        {items.map((c) => {
          const current = pathname === `/c/${c.id}`;
          return (
            <li key={c.id} className={`group flex items-center rounded-lg ${current ? "bg-hairline" : "hover:bg-hairline"}`}>
              <Link
                href={`/c/${c.id}`}
                aria-current={current ? "page" : undefined}
                onClick={closeDrawer}
                className={`min-w-0 flex-1 truncate px-3 py-2 text-sm pointer-coarse:py-3 ${current ? "font-medium" : ""}`}
              >
                {c.title}
              </Link>
              <button
                type="button"
                onClick={() => remove(c)}
                disabled={deleting === c.id}
                aria-label={`Delete ${c.title}`}
                title="Delete"
                className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:text-danger disabled:opacity-30 pointer-coarse:size-11 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100 pointer-fine:focus-visible:opacity-100"
              >
                <TrashIcon className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}