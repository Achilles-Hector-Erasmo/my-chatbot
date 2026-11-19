// Chat shell: sidebar (conversation list) + mode picker + main area. Phase 2.
// Cache Components is on: read the session inside a component wrapped in <Suspense>,
// never with a top-level await here (see node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md).
import { Suspense } from "react";
import { requireUser } from "@/lib/session";
import { SignOutButton } from "@/components/auth/SignOutButton";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1">
      <aside aria-label="Conversations" className="hidden w-64 border-r md:block">
        {/* TODO: conversation list, New chat, ModePicker */
          <Suspense fallback={null}>
            <CurrentUser />
          </Suspense>
        }
      </aside>
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}

async function CurrentUser() {
  const user = await requireUser();
  return (
    <div className="flex flex-col gap-1 p-4 text-sm">
      <p className="truncate">{user.email}</p>
      <SignOutButton />
    </div>
  );
}