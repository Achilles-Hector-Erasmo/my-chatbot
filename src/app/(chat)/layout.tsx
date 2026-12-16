// Chat shell: sidebar (app name, New chat, Recents, profile at the bottom) + main area. Phase 2.
// Phones: the sidebar is a native popover drawer, opened by ☰. Esc, tapping outside or picking a chat closes it; no React state.
// Desktop (md:): the same <aside> is reset to a normal, always-visible column.
// Cache Components is on: read the session inside a component wrapped in <Suspense>,
// never with a top-level await here (see node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md).
import { Suspense } from "react";
import { Profile } from "@/components/auth/Profile";
import { ConversationList } from "@/components/chat/ConversationList";
import { NewChatButton } from "@/components/chat/NewChatButton";
import { MenuIcon } from "@/components/ui/icons";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex h-dvh overflow-hidden">
      <aside
        id="sidebar"
        popover="auto"
        aria-label="Sidebar"
        className="m-0 h-dvh w-72 max-w-[85vw] flex-col overflow-hidden border-0 border-r bg-surface p-0 text-ink backdrop:bg-black/40 open:flex md:static md:flex md:w-64 md:max-w-none"
      >
        <p className="px-4 pt-4 pb-3 font-semibold">my-chatbot</p>
        <NewChatButton />
        <p className="px-4 pt-5 pb-1 text-xs font-medium text-muted">Recents</p>
        <Suspense fallback={<div className="flex-1" />}>
          <ConversationList />
        </Suspense>
        {/* Fallback is the same height, so nothing jumps when the account loads */}
        <Suspense fallback={<div className="h-[61px] shrink-0 border-t" />}>
          <Profile />
        </Suspense>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-1 border-b px-1.5 md:hidden">
          <button
            type="button"
            popoverTarget="sidebar"
            aria-label="Open menu"
            className="grid size-11 place-items-center rounded-lg hover:bg-hairline"
          >
            <MenuIcon className="size-5" />
          </button>
          <p className="flex-1 font-semibold">my-chatbot</p>
          <NewChatButton iconOnly />
        </header>
        <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}