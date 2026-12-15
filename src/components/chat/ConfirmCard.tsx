"use client";
// approval-required → Approve / Reject (FR-6). High risk looks different. Focus moves here when it appears.
// After a click the card collapses to one line; when the server answers, ToolCard shows the result instead.
import { useEffect, useRef, useState } from "react";
import { whoIsAffected } from "./labels";

export type Decision = "approve" | "reject"; // the API keeps "reject", while the button says "Cancel"

type Props = {
  tool: string;
  label: string;
  risk: "low" | "high";
  summary: string;
  input: unknown;
  disabled: boolean;
  onDecide: (decision: Decision) => void;
};

export function ConfirmCard({ tool, label, risk, summary, input, disabled, onDecide }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [decided, setDecided] = useState<Decision | null>(null);
  useEffect(() => {
    ref.current?.focus(); // keyboard and screen-reader users land on the decision
  }, []);

  function decide(decision: Decision) {
    setDecided(decision);
    onDecide(decision);
  }

  if (decided) {
    return (
      <p>
        {decided === "approve" ? `✓ Approved: ${label}` : `– Cancelled: ${label}`}
      </p>
    );
  }

  const high = risk === "high";
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label={`Approve: ${summary}?`}
      className={`mb-2 rounded-lg border p-3 text-sm ${
        high ? "border-red-400 bg-red-50/50 dark:border-red-800 dark:bg-red-950/20" : "border-amber-400 dark:border-amber-700"
      }`}
    >
      <p className="text-xs text-neutral-500">{label} · needs your approval</p>
      <p className="mt-1 font-medium">{summary}</p>
      <p className={`mt-1 text-xs ${high ? "text-red-700 dark:text-red-300" : "text-neutral-500"}`}>
        {high && "⚠ "}
        {whoIsAffected(tool, risk)}
      </p>
      <details className="mt-2 text-xs text-neutral-500">
        <summary className="cursor-pointer">Exact details</summary>
        <pre className="mt-1 overflow-x-auto">{JSON.stringify(input, null, 2)}</pre>
      </details>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => decide("approve")}
          className="min-h-11 rounded-md bg-blue-600 px-4 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Approve
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => decide("reject")}
          className="min-h-11 rounded-md border px-4 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-800"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}