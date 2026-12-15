// New chat = a plain link with a full page load on purpose (no client JavaScript): Cache Components keeps hidden pages
// (and their chat state) alive, and after history.replaceState the router still thinks it is on "/",
// so a <Link href="/"> would not start a fresh chat. A full load also closes the phone drawer.
/* eslint-disable @next/next/no-html-link-for-pages -- a full page load is the point here (see above) */
import { PlusIcon } from "@/components/ui/icons";

export function NewChatButton({ iconOnly = false }: { iconOnly?: boolean }) {
  if (iconOnly) {
    return (
      <a href="/" aria-label="New chat" className="grid size-11 place-items-center rounded-lg hover:bg-hairline">
        <PlusIcon className="size-5" />
      </a>
    );
  }
  return (
    <a
      href="/"
      className="mx-3 flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm font-medium hover:bg-hairline"
    >
      <PlusIcon className="size-4" />
      New chat
    </a>
  );
}