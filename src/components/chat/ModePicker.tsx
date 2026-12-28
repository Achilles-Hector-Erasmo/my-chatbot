"use client";
// Approval-mode dropdown, bottom-left inside the message box (FR-6): shows the current mode, opens a menu with all three.
// Choosing Allow all opens AllowAllWarning first; onChange runs only after the user confirms.
import { useEffect, useRef, useState } from "react";
import type { ApprovalMode } from "@/lib/mcp/policy";
import { AllowAllWarning } from "./AllowAllWarning";

const MODES: { value: ApprovalMode; label: string; hint: string }[] = [
  { value: "ask", label: "Ask", hint: "You approve every change." },
  { value: "smart", label: "Smart", hint: "You approve deletes, event edits, and changes that affect other people." },
  { value: "allow_all", label: "Allow all", hint: "All changes run without asking, including deletes." },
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
    if (disabled || next === mode) return; // disabled can start while the menu is open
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
        aria-label={`Approvals: ${current.label}. Change approval mode`}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={`flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm hover:bg-hairline aria-disabled:opacity-50 ${
          mode === "allow_all" ? "text-danger" : "text-muted hover:text-ink"
        }`}
      >
        Approvals: {current.label}
        <span aria-hidden="true">▾</span>
      </button>

      {open && (
        // Opens upward and to the right, because the picker sits bottom-left in the message box.
        <div className="absolute bottom-full left-0 z-10 mb-1 w-72 max-w-[calc(100vw-2rem)] rounded-lg border bg-surface p-1 text-sm shadow-lg">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={m.value === mode}
              autoFocus={m.value === mode}
              onClick={() => choose(m.value)}
              className="flex w-full items-start gap-2 rounded-md px-2 py-2 text-left hover:bg-hairline"
            >
              <span aria-hidden="true" className="w-4 shrink-0">
                {m.value === mode ? "✓" : ""}
              </span>
              <span>
                <span className={`block font-medium ${m.value === "allow_all" ? "text-danger" : ""}`}>{m.label}</span>
                <span className="block text-muted">{m.hint}</span>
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