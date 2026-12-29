// NDJSON stream contract between /api/chat (+ /api/tool-calls/[id]) and the browser. Plan §5.2.
// Shared by server (encode.ts) and client (parse.ts), so keep it free of server-only imports.

export type StreamEvent =
  // Always first: Stop needs the reply's id. question: the one it answers, with all its versions (M2). Not after an approval.
  | { type: "start"; messageId: string; question?: { id: string; versions: string[] } }
  | { type: "conversation"; id: string; title: string }
  | { type: "text-delta"; messageId: string; delta: string }
  | { type: "tool-start"; toolCallId: string; tool: string; input: unknown }
  | { type: "tool-result"; toolCallId: string; ok: true; display: ToolDisplay | null }
  | { type: "tool-error"; toolCallId: string; message: string; retryable: boolean }
  | {
      type: "approval-required";
      toolCallId: string;
      tool: string;
      risk: "low" | "high";
      summary: string;
      input: unknown;
      display: ToolDisplay | null; // "target" or "duplicate", if there is one
    }
  | { type: "model-fallback"; from: string; to: string } // from: gemini-3.8-flash to: gemini-3.6-flash
  | { type: "model-waiting" } // no model answered yet, and they are being asked again (C12)
  | { type: "reconnect-google" }
  | { type: "error"; message: string; retryable: boolean }
  | { type: "done"; messageId: string; status: "complete" | "interrupted" | "awaiting_approval" | "cut_off" }; // cut_off: ended early, but not by Stop; saved as "interrupted"

export type ToolDisplay =
  | {
      kind: "events";
      items: { title: string; start: string; end: string; location?: string; link?: string }[];
    }
  | { kind: "emails"; items: { id: string; from: string; subject: string; date: string }[] }
  | { kind: "email"; from: string; subject: string; body: string }
  | { kind: "draft-created"; to: string[]; subject: string; link?: string } // a created event uses "events"
  | { kind: "tasks"; items: { id: string; title: string; due?: string; status: string }[] }
  | { kind: "discord-posted"; channel: string; messageId: string; timestamp: string }
  // The existing item a call changes. title null = it couldn't be looked up. series = a whole recurring event.
  | { kind: "target"; item: "event" | "task"; title: string | null; when?: string; series?: boolean }
  // Open tasks that already have the name of the task a call would create. due = the earliest. Only for the approval card.
  | { kind: "duplicate"; count: number; due?: string };