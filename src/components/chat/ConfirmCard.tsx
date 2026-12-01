"use client";
// approval-required → Approve / Reject (FR-6). High risk looks different. Focus moves here when it appears.
import { useEffect, useRef } from "react";

export type Decision = "approve" | "reject";

type Props = {
  label: string;
  risk: "low" | "high";
  summary: string;
  input: unknown;
  disabled: boolean;
  onDecide: (decision: Decision) => void;
};

export function ConfirmCard({ label, risk, summary, input, disabled, onDecide }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus(); // keyboard and screen-reader users land on the decision
  }, []);

  const high = risk === "high";
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={`Approve ${label}?`}
      className={`mb-2 whitespace-normal rounded-lg border-2 p-3 text-sm ${high ? "border-red-500" : "border-amber-500"}`}
    >
      <p className="font-medium">{high ? "⚠ Needs your approval: this affects other people" : "Needs your approval"}</p>
      <p className="mt-1">{summary}</p>
      <details className="mt-1 opacity-70">
        <summary className="cursor-pointer">Exact details</summary>
        <pre className="mt-1 overflow-x-auto text-xs">{JSON.stringify(input, null, 2)}</pre>
      </details>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onDecide("approve")}
          className="rounded bg-neutral-900 px-3 py-1 text-white disabled:opacity-50 dark:bg-white dark:text-black"
        >
          Approve
        </button>
        <button type="button" disabled={disabled} onClick={() => onDecide("reject")} className="rounded border px-3 py-1 disabled:opacity-50">
          Reject
        </button>
      </div>
    </div>
  );
}