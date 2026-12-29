"use client";
// One question of the user: the bubble, and a pencil that turns it into a text box (M2). Sending makes a second version.
// Mouse: the pencil shows on hover or focus. Touch: always shown, 44 px. Hidden while a reply is running.
import { useState } from "react";
import { PencilIcon } from "@/components/ui/icons";
import { MESSAGE_BOX_ID } from "./Composer";

type Props = {
  text: string;
  busy: boolean; // a reply is running: press Stop first
  acted: boolean; // an action may have run since this question, and an edit won't undo it
  onEdit: (text: string) => void;
};

export function UserMessage({ text, busy, acted, onEdit }: Props) {
  const [mode, setMode] = useState<"shown" | "editing" | "closed">("shown"); // closed: shown again, and the pencil gets the focus back

  if (mode === "editing") {
    return <EditBox text={text} busy={busy} acted={acted} onSend={onEdit} onClose={() => setMode("closed")} />;
  }
  return (
    <div className="group flex max-w-[80%] items-start gap-1 self-end">
      <button
        type="button"
        disabled={busy}
        autoFocus={mode === "closed"}
        onClick={() => setMode("editing")}
        aria-label="Edit message"
        title="Edit"
        className="mt-1 grid size-8 shrink-0 place-items-center rounded-md text-muted hover:text-ink disabled:invisible pointer-coarse:mt-0 pointer-coarse:size-11 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100 pointer-fine:focus-visible:opacity-100"
      >
        <PencilIcon className="size-4" />
      </button>
      <div className="min-w-0 whitespace-pre-wrap wrap-anywhere rounded-2xl bg-hairline px-4 py-2">{text}</div>
    </div>
  );
}

type EditBoxProps = { text: string; busy: boolean; acted: boolean; onSend: (text: string) => void; onClose: () => void };

/** Enter sends, Shift+Enter adds a line, Esc cancels. Unchanged text only closes the box. */
export function EditBox({ text, busy, acted, onSend, onClose }: EditBoxProps) {
  const [draft, setDraft] = useState(text);
  const trimmed = draft.trim();

  function submit() {
    if (!trimmed || busy) return;
    if (trimmed === text) return onClose();
    document.getElementById(MESSAGE_BOX_ID)?.focus(); // this box disappears, so the focus needs a new place
    onSend(trimmed);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="w-full rounded-2xl border border-line bg-surface p-2 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent"
    >
      <textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        autoFocus
        onFocus={(e) => e.currentTarget.setSelectionRange(draft.length, draft.length)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return; // Enter and Esc that only confirm or drop a word in a Chinese or Japanese keyboard
          if (e.key === "Escape") onClose();
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        aria-label="Edit message (Enter to send, Shift+Enter for a new line, Esc to cancel)"
        className="block field-sizing-content max-h-60 min-h-16 w-full resize-none bg-transparent px-2 py-1.5 focus-visible:outline-none"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {acted && <p className="mr-auto px-2 text-sm text-warn">⚠ Actions that already ran won&apos;t be undone.</p>}
        <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-line px-4 hover:bg-hairline">
          Cancel
        </button>
        <button
          type="submit"
          disabled={!trimmed || busy}
          className="min-h-11 rounded-lg bg-accent px-4 font-medium text-on-accent hover:opacity-90 disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </form>
  );
}
