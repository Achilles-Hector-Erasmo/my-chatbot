"use client";
// One chat in the sidebar: the link, and a ⋮ menu with Rename and Delete (C6). The open chat is highlighted.
// Mouse: ⋮ shows on hover or focus. Touch: always shown, 44 px.
// The menu is a native popover: the browser closes it on Esc or a click outside, and the scrolling list can't cut it off.
// It is placed with CSS anchor positioning; browsers without that show it in the middle of the screen.
import Link from "next/link";
import { useRef, useState } from "react";
import { MoreIcon, PencilIcon, TrashIcon } from "@/components/ui/icons";
import { TITLE_MAX } from "@/lib/title";

// Phones: picking a chat closes the drawer (the sidebar is a native popover). Desktop: it is never "open", so nothing happens.
function closeDrawer() {
  const sidebar = document.getElementById("sidebar");
  if (sidebar?.matches(":popover-open")) sidebar.hidePopover();
}

type Props = {
  id: string;
  title: string;
  current: boolean;
  busy: boolean; // being deleted
  error?: string; // why the last rename didn't work
  onRename: (raw: string) => void;
  onDelete: () => void;
};

export function ConversationRow({ id, title, current, busy, error, onRename, onDelete }: Props) {
  const [editing, setEditing] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = `chat-menu-${id}`;
  const anchor = `--${menuId}`;

  // Close the menu first: that gives the focus back to ⋮, and the rename box or dialog takes it from there.
  function pick(action: () => void) {
    menuRef.current?.hidePopover();
    action();
  }

  return (
    <li>
      <div className={`group flex items-center rounded-lg ${current ? "bg-hairline" : "hover:bg-hairline"}`}>
        {editing ? (
          <RenameBox
            title={title}
            onSave={(raw) => {
              setEditing(false);
              onRename(raw);
            }}
            onCancel={() => setEditing(false)}
            returnFocus={() => buttonRef.current?.focus()}
          />
        ) : (
          <Link
            href={`/c/${id}`}
            aria-current={current ? "page" : undefined}
            onClick={closeDrawer}
            className={`min-w-0 flex-1 truncate px-3 py-2 text-sm pointer-coarse:py-3 ${current ? "font-medium" : ""}`}
          >
            {title}
          </Link>
        )}
        {/* popoverTarget also reports open/closed to screen readers, so there is no aria-expanded to keep in step */}
        <button
          ref={buttonRef}
          type="button"
          popoverTarget={menuId}
          disabled={busy}
          aria-haspopup="true"
          aria-label={`Options for ${title}`}
          title="Options"
          style={{ anchorName: anchor }}
          className="grid size-8 shrink-0 place-items-center rounded-md text-muted hover:text-ink disabled:opacity-30 pointer-coarse:size-11 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-has-[:popover-open]:opacity-100 pointer-fine:focus-visible:opacity-100"
        >
          <MoreIcon className="size-4" />
        </button>
        <div
          ref={menuRef}
          id={menuId}
          popover="auto"
          style={{ positionAnchor: anchor }}
          className="m-auto w-40 rounded-lg border bg-surface p-1 text-sm text-ink shadow-lg supports-[position-area:bottom]:inset-auto supports-[position-area:bottom]:m-0 supports-[position-area:bottom]:[position-area:bottom_span-left] supports-[position-area:bottom]:[position-try-fallbacks:flip-block]"
        >
          <button
            type="button"
            onClick={() => pick(() => setEditing(true))}
            className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-hairline pointer-coarse:min-h-11"
          >
            <PencilIcon className="size-4" />
            Rename
          </button>
          <button
            type="button"
            onClick={() => pick(onDelete)}
            className="flex min-h-9 w-full items-center gap-2 rounded-md px-2 text-left text-danger hover:bg-hairline pointer-coarse:min-h-11"
          >
            <TrashIcon className="size-4" />
            Delete
          </button>
        </div>
      </div>
      {error && !editing && (
        <p role="alert" className="px-3 py-1 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

type RenameBoxProps = { title: string; onSave: (raw: string) => void; onCancel: () => void; returnFocus: () => void };

/** Enter or leaving the box saves, Esc cancels. */
function RenameBox({ title, onSave, onCancel, returnFocus }: RenameBoxProps) {
  const done = useRef(false); // Enter and Esc also make the box lose focus: that blur must not save again
  function finish(action: () => void) {
    if (done.current) return;
    done.current = true;
    action();
  }

  return (
    // A form, so that Enter saves, but not the Enter that only confirms a word in a Chinese or Japanese keyboard.
    <form
      className="min-w-0 flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        const raw = new FormData(e.currentTarget).get("title") as string;
        finish(() => {
          returnFocus();
          onSave(raw);
        });
      }}
    >
      <input
        name="title"
        defaultValue={title}
        maxLength={TITLE_MAX}
        autoFocus
        autoComplete="off"
        aria-label="Chat name"
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => {
          const raw = e.currentTarget.value;
          finish(() => onSave(raw));
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
          e.preventDefault(); // on a phone-sized window, Esc would also close the drawer
          finish(() => {
            returnFocus();
            onCancel();
          });
        }}
        // Same height as the link, so the list doesn't move. 16 px text on touch: iPhones zoom the page into anything smaller.
        className="h-9 w-full rounded-lg border border-line bg-surface px-[11px] text-sm pointer-coarse:h-11 pointer-coarse:text-base"
      />
    </form>
  );
}
