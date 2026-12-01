"use client";
// Warning dialog shown before switching to allow_all (FR-6).
// Native <dialog> + showModal(): the page behind can't be clicked, focus stays inside, Esc cancels.
import { useEffect, useRef } from "react";

type Props = { open: boolean; onConfirm: () => void; onCancel: () => void };

export function AllowAllWarning({ open, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={onCancel} // Esc
      aria-labelledby="allow-all-title"
      aria-describedby="allow-all-text"
      className="m-auto max-w-md rounded-lg border bg-white p-5 text-sm text-black backdrop:bg-black/50 dark:bg-neutral-900 dark:text-white"
    >
      <h2 id="allow-all-title" className="text-lg font-semibold">
        Allow all actions in this chat?
      </h2>
      <div id="allow-all-text" className="mt-2 flex flex-col gap-2">
        <p>The assistant will make changes without asking you first, including changes that affect other people:</p>
        <ul className="list-disc pl-5">
          <li>creating and completing tasks</li>
          <li>creating calendar events, also with guests (they get an invitation email)</li>
          <li>creating Gmail drafts, and posting to Discord</li>
        </ul>
        <p>This applies to this chat only. You can switch back at any time.</p>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        {/* Cancel comes first, so it gets the focus: the safe choice is the default one */}
        <button type="button" onClick={onCancel} className="rounded border px-3 py-1">
          Cancel
        </button>
        <button type="button" onClick={onConfirm} className="rounded bg-red-600 px-3 py-1 text-white">
          Allow all
        </button>
      </div>
    </dialog>
  );
}