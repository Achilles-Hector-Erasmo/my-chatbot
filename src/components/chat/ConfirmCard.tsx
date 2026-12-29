"use client";
// approval-required → Approve / Cancel (FR-6). Title = the action, then who it affects. Focus moves here when it appears.
// After a click the card collapses to one line; when the server answers, ToolCard shows the result instead.
import { useEffect, useId, useRef, useState } from "react";
import { whoIsAffected } from "./labels";

export type Decision = "approve" | "reject"; // the API keeps "reject", while the button says "Cancel"

type Props = {
  tool: string;
  label: string;
  risk: "low" | "high";
  summary: string;
  warning?: string; // shown under the summary; it never blocks Approve
  input: unknown;
  disabled: boolean;
  onDecide: (decision: Decision) => void;
};

export function ConfirmCard({ tool, label, risk, summary, warning, input, disabled, onDecide }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const warningId = useId();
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
      <p className="mb-1 text-xs text-muted">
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
      aria-describedby={warning && warningId} // read out when focus moves to the card
      className={`mb-2 rounded-lg border p-3 text-sm ${
        high ? "border-danger bg-danger/5" : "border-warn bg-surface"
      }`}
    >
      <p className="text-xs text-muted">{label} · needs your approval</p>
      <p className="mt-1 font-medium">{summary}</p>
      {warning && (
        <p id={warningId} className="mt-1 text-warn">
          ⚠ {warning}
        </p>
      )}
      <p className={`mt-1 text-xs ${high ? "text-danger" : "text-muted"}`}>
        {high && "⚠ "}
        {whoIsAffected(tool, risk)}
      </p>
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer">Exact details</summary>
        <pre className="mt-1 overflow-x-auto">{JSON.stringify(input, null, 2)}</pre>
      </details>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => decide("approve")}
          className="min-h-11 rounded-md bg-accent px-4 font-medium text-on-accent hover:opacity-90 disabled:opacity-50"
        >
          Approve
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => decide("reject")}
          className="min-h-11 rounded-md border border-line px-4 hover:bg-hairline disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}