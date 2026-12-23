"use client";
// Sidebar, browser half: re-reads GET /api/conversations after each chat turn, without remounting the open chat.
// Rename (C6): PATCH /api/conversations/[id]. The new name shows at once and is undone if the request fails.
// Delete (FR-2): DELETE /api/conversations/[id]; its messages and tool calls go with it.
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cleanTitle, EMPTY_TITLE } from "@/lib/title";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConversationRow } from "./ConversationRow";

const CHANGED = "conversations-changed";
export const notifyConversationsChanged = () => window.dispatchEvent(new Event(CHANGED));

type Item = { id: string; title: string };

export function ConversationLinks({ initialItems }: { initialItems: Item[] }) {
  const pathname = usePathname();
  const [items, setItems] = useState(initialItems);
  const [confirming, setConfirming] = useState<Item | null>(null); // the chat the delete dialog asks about
  const [deleting, setDeleting] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<{ id: string; text: string } | null>(null);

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

  async function rename({ id, title: old }: Item, raw: string) {
    const title = cleanTitle(raw);
    setRenameError(title === null ? { id, text: EMPTY_TITLE } : null);
    if (title === null || title === old) return;
    const show = (next: string) => setItems((list) => list.map((c) => (c.id === id ? { ...c, title: next } : c)));
    show(title);
    try {
      const res = await fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      show(title); // again: a reload of the list may have brought the old name back meanwhile
    } catch {
      show(old);
      setRenameError({ id, text: "Couldn't rename the chat. Please try again." });
    }
  }

  async function remove({ id }: Item) {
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
        {items.map((c) => (
          <ConversationRow
            key={c.id}
            id={c.id}
            title={c.title}
            current={pathname === `/c/${c.id}`}
            busy={deleting === c.id}
            error={renameError?.id === c.id ? renameError.text : undefined}
            onRename={(raw) => rename(c, raw)}
            onDelete={() => setConfirming(c)}
          />
        ))}
      </ul>
      {/* Inside the sidebar on purpose: on phones, a dialog outside it would close the drawer */}
      <ConfirmDialog
        open={confirming !== null}
        title="Delete this chat?"
        text={`"${confirming?.title ?? ""}" and its messages will be deleted. This can't be undone.`}
        confirmLabel="Delete"
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          setConfirming(null);
          if (confirming) remove(confirming);
        }}
      />
    </nav>
  );
}