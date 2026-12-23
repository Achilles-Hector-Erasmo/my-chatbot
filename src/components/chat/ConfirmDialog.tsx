"use client";
// "Are you sure?" dialog for an action that can't be undone. Same native <dialog> pattern as AllowAllWarning:
// the page behind can't be clicked, focus stays inside, Esc cancels, and closing gives the focus back.
import { useEffect, useId, useRef } from "react";

type Props = {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ open, title, text, confirmLabel, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={onCancel} // Esc
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      className="m-auto w-[calc(100vw-2rem)] max-w-md rounded-lg border bg-surface p-5 text-sm text-ink backdrop:bg-black/50"
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        {title}
      </h2>
      <p id={`${id}-text`} className="mt-2 wrap-anywhere">
        {text}
      </p>
      <div className="mt-4 flex justify-end gap-2">
        {/* Cancel comes first, so it gets the focus: the safe choice is the default one */}
        <button type="button" onClick={onCancel} className="min-h-11 rounded-md border border-line px-4 hover:bg-hairline">
          Cancel
        </button>
        <button type="button" onClick={onConfirm} className="min-h-11 rounded-md bg-danger px-4 font-medium text-bg hover:opacity-90">
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
