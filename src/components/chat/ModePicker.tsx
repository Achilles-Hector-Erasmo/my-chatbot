"use client";
// Approval-mode dropdown under the message box (FR-6): shows the current mode, opens a menu with all three.
// Choosing Allow all opens AllowAllWarning first; onChange runs only after the user confirms.
import { useEffect, useRef, useState } from "react";
import type { ApprovalMode } from "@/lib/mcp/policy";
import { AllowAllWarning } from "./AllowAllWarning";

const MODES: { value: ApprovalMode; label: string; hint: string }[] = [
  { value: "ask", label: "Ask", hint: "You approve every change." },
  { value: "smart", label: "Smart", hint: "You approve only changes that affect other people." },
  { value: "allow_all", label: "Allow all", hint: "Changes run without asking." },
];

type Props = { mode: ApprovalMode; disabled?: boolean; onChange: (mode: ApprovalMode) => void };

export function ModePicker({ mode, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [warningOpen, setWarningOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Like any menu: a click outside or Esc closes it.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus(); // don't leave keyboard users stranded
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function choose(next: ApprovalMode) {
    setOpen(false);
    buttonRef.current?.focus(); // the dialog gives focus back to this button when it closes
    if (next === mode) return;
    if (next === "allow_all") setWarningOpen(true);
    else onChange(next);
  }

  const current = MODES.find((m) => m.value === mode) ?? MODES[0];
  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-disabled={disabled} // not `disabled`: that would drop keyboard focus while a change saves
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Approval mode: ${current.label}`}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={`flex items-center gap-1 rounded px-2 py-1 text-sm hover:bg-neutral-100 aria-disabled:opacity-50 dark:hover:bg-neutral-800 ${mode === "allow_all" ? "text-red-600" : ""}`}
      >
        {current.label}
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        // Opens upward, because the picker sits at the bottom of the screen.
        <div className="absolute bottom-full right-0 z-10 mb-1 w-72 rounded-lg border bg-white p-1 text-sm shadow-lg dark:bg-neutral-900">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={m.value === mode}
              autoFocus={m.value === mode}
              onClick={() => choose(m.value)}
              className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <span aria-hidden="true" className="w-4 shrink-0">
                {m.value === mode ? "✓" : ""}
              </span>
              <span>
                <span className={`block font-medium ${m.value === "allow_all" ? "text-red-600" : ""}`}>{m.label}</span>
                <span className="block opacity-70">{m.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      <AllowAllWarning
        open={warningOpen}
        onCancel={() => setWarningOpen(false)}
        onConfirm={() => {
          setWarningOpen(false);
          onChange("allow_all");
        }}
      />
    </div>
  );
}