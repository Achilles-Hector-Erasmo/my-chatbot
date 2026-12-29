// What a streaming reply is doing right now, as one short line (shown in the reply and read by screen readers),
// and how a reply that ended early is shown. Pure, so it can be tested without a browser.
import { classifyRisk } from "@/lib/mcp/policy";
import type { StreamEvent } from "@/lib/stream/types";
import { INTERRUPTED } from "./labels";

export type Phase =
  | { kind: "sending" } // request sent, server hasn't answered yet
  | { kind: "thinking" } // server answered, no text yet (the model is thinking or reading a tool result)
  | { kind: "waiting" } // no model answered yet, and the server asks them again
  | { kind: "running"; label: string } // a tool runs, e.g. "Tasks"
  | { kind: "writing" } // text is arriving
  | { kind: "stopping" }; // Stop was pressed; the server ends the reply within about a second

export const RUNNING_ELSEWHERE = "Still working…"; // the reply runs on the server and this page polls it (M1)

export const STILL_WORKING_MS = 10_000; // no new phase for this long: say so

// The stream ended without "done" and nobody pressed Stop: the server hit its time limit or lost the connection. C8.
export const CUT_OFF = "The reply was cut off before it finished. Please try again.";
const CHECK_FIRST = "Some actions may already have run. Check them before retrying.";
export const CUT_OFF_ACTED = `The reply was cut off. ${CHECK_FIRST}`;
export const NO_ANSWER = "Gemini didn't answer. Please try again."; // after a reload: the exact error isn't saved
export const CUT_OFF_NO_RETRY = "The reply was cut off before it finished. Reload to see what was saved.";

export function statusText(phase: Phase, slow: boolean): string {
  const text =
    phase.kind === "sending"
      ? "Sending…"
      : phase.kind === "thinking"
        ? "Thinking…"
        : phase.kind === "waiting"
          ? "Gemini is busy. Still trying…"
          : phase.kind === "running"
            ? `Running: ${phase.label}…`
            : phase.kind === "stopping"
              ? "Stopping…"
              : "Writing…";
  return slow && phase.kind !== "writing" && phase.kind !== "waiting" ? `${text} Still working, hang on.` : text;
}

/** For screen readers once the reply is finished (the message list itself is no longer read aloud). */
export function outcomeText(status: Extract<StreamEvent, { type: "done" }>["status"]): string {
  if (status === "awaiting_approval") return "Waiting for your approval.";
  if (status === "interrupted") return "Reply stopped.";
  if (status === "cut_off") return "Reply cut off.";
  return "Reply ready.";
}

/** A stream that ended without "done". started: the server answered. stopped: the user pressed Stop.
 *  status labels the reply; toolError replaces the status of calls still shown as running. */
export function endWithoutDone(started: boolean, stopped: boolean) {
  return {
    status: started && !stopped ? ("cut_off" as const) : ("interrupted" as const),
    toolError: stopped ? "Stopped." : INTERRUPTED,
  };
}

/** The tool changes something (a task, an event, a draft, a Discord post). Once one starts, it may have run,
 *  even if it then timed out: Google can finish the change after we stop waiting. */
export function isAction(tool: string): boolean {
  return classifyRisk(tool, {}) !== "read_only";
}

type Call = { tool: string; status: string; error?: string | null };

/** An action among these calls ran, or may have. One the user cancelled, or never decided on, did not. */
export const mayHaveActed = (calls: Call[]) =>
  calls.some(
    ({ tool, status, error }) =>
      isAction(tool) && status !== "pending_approval" && !(status === "failed" && (error === "Rejected." || error?.startsWith("Skipped"))),
  );

/** The server's own error, with the same warning if an action started before it. */
export const errorText = (message: string, actionStarted: boolean) => (actionStarted ? `${message} ${CHECK_FIRST}` : message);

/** The ErrorCard text for a cut-off reply. Retrying after an action started could do it twice, so warn first. */
export function cutOffText(canRetry: boolean, actionStarted: boolean): string {
  if (!canRetry) return CUT_OFF_NO_RETRY; // an approval can't be decided twice; the saved state shows after a reload
  return actionStarted ? CUT_OFF_ACTED : CUT_OFF;
}
