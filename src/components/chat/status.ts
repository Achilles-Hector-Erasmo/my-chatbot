// What a streaming reply is doing right now, as one short line (shown in the reply and read by screen readers).
// Pure, so it can be tested without a browser.
import type { StreamEvent } from "@/lib/stream/types";

export type Phase =
  | { kind: "sending" } // request sent, server hasn't answered yet
  | { kind: "thinking" } // server answered, no text yet (the model is thinking or reading a tool result)
  | { kind: "running"; label: string } // a tool runs, e.g. "Tasks"
  | { kind: "writing" }; // text is arriving

export const STILL_WORKING_MS = 10_000; // no new phase for this long: say so

export function statusText(phase: Phase, slow: boolean): string {
  const text =
    phase.kind === "sending"
      ? "Sending…"
      : phase.kind === "thinking"
        ? "Thinking…"
        : phase.kind === "running"
          ? `Running: ${phase.label}…`
          : "Writing…";
  return slow && phase.kind !== "writing" ? `${text} Still working, hang on.` : text;
}

/** For screen readers once the reply is finished (the message list itself is no longer read aloud). */
export function outcomeText(status: Extract<StreamEvent, { type: "done" }>["status"]): string {
  if (status === "awaiting_approval") return "Waiting for your approval.";
  if (status === "interrupted") return "Reply stopped.";
  return "Reply ready.";
}