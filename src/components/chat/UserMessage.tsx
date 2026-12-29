"use client";
// One question of the user: the bubble, and a pencil that turns it into a text box (M2). Sending makes a second version.
// With more than one version, ‹ 1/2 › below the bubble switches between them.
// Mouse: the pencil shows on hover or focus. Touch: always shown, 44 px. Hidden while a reply is running.
import { useState, type ReactNode } from "react";
import { NextIcon, PencilIcon, PreviousIcon } from "@/components/ui/icons";
import { MESSAGE_BOX_ID } from "./Composer";

type Props = {
  id: string;
  text: string;
  versions?: string[]; // ids of all versions, oldest first, this one included
  busy: boolean; // a reply is running (press Stop first), or another version is loading
  acted: boolean; // an action may have run since this question, and an edit won't undo it
  onEdit: (text: string) => void;
  onShowVersion: (id: string) => void;
};

export function UserMessage({ id, text, versions = [], busy, acted, onEdit, onShowVersion }: Props) {
  const [mode, setMode] = useState<"shown" | "editing" | "closed">("shown"); // closed: shown again, and the pencil gets the focus back

  if (mode === "editing") {
    return <EditBox text={text} busy={busy} acted={acted} onSend={onEdit} onClose={() => setMode("closed")} />;
  }
  return (
    <div className="group flex max-w-[80%] flex-col items-end self-end">
      <div className="flex max-w-full items-start gap-1">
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
      {versions.length > 1 && <VersionSwitch id={id} versions={versions} busy={busy} onShow={onShowVersion} />}
    </div>
  );
}

type SwitchProps = { id: string; versions: string[]; busy: boolean; onShow: (id: string) => void };

function VersionSwitch({ id, versions, busy, onShow }: SwitchProps) {
  const at = versions.indexOf(id);
  const arrow = (label: string, target: string | undefined, icon: ReactNode) => {
    const off = busy || !target;
    return (
      // aria-disabled, not disabled: at the last version the pressed arrow turns off, and a disabled button would lose the focus.
      <button
        type="button"
        aria-disabled={off}
        onClick={() => !off && onShow(target)}
        aria-label={label}
        title={label}
        className="grid size-8 place-items-center rounded-md hover:text-ink aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:opacity-40 pointer-coarse:size-11"
      >
        {icon}
      </button>
    );
  };
  return (
    <div role="group" aria-label={`Version ${at + 1} of ${versions.length}`} className="flex items-center text-xs text-muted">
      {arrow("Previous version", versions[at - 1], <PreviousIcon className="size-4" />)}
      <span aria-hidden className="tabular-nums">
        {at + 1}/{versions.length}
      </span>
      {arrow("Next version", versions[at + 1], <NextIcon className="size-4" />)}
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
