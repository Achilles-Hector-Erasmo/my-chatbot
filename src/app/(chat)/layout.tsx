// Chat shell: sidebar (conversation list) + mode picker + main area. Phase 2.
// Cache Components is on: read the session inside a component wrapped in <Suspense>,
// never with a top-level await here (see node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md).
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { ConversationList } from "@/components/chat/ConversationList";
import { NewChatButton } from "@/components/chat/NewChatButton";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex h-dvh overflow-hidden">
      <aside aria-label="Conversations" className="hidden w-64 shrink-0 flex-col border-r md:flex">
        {/* Fallback is the same height, so the button doesn't jump when the account loads */}
        <Suspense fallback={<div className="h-20 shrink-0 border-b" />}>
          <CurrentUser />
        </Suspense>
        <NewChatButton />
        <Suspense fallback={null}>
          <ConversationList />
        </Suspense>
      </aside>
      <main className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}

async function CurrentUser() {
  const user = await requireUser();
  return (
    <div className="flex h-20 shrink-0 flex-col justify-center gap-1 border-b px-4 text-sm">
      <p className="truncate">{user.email}</p>
      <SignOutButton />
    </div>
  );
}