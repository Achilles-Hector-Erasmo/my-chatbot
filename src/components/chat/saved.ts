// A saved message and its tool calls → what the chat shows. Used on page load and while a running reply is polled (M1).
// Pure, so it can be tested without a browser or a database.
import type { listMessages, listToolCalls } from "@/lib/db/queries";
import { activeLine, versionsOf, withParents } from "@/lib/branches";
import { summarizeCall } from "@/lib/mcp/display";
import { savedToolState } from "./labels";
import type { ChatMessage } from "./MessageList";
import { CUT_OFF_ACTED, cutOffText, isAction, NO_ANSWER } from "./status";
import type { ToolItem } from "./ToolCard";

export type MessageRow = Awaited<ReturnType<typeof listMessages>>[number];
export type ToolCallRow = Awaited<ReturnType<typeof listToolCalls>>[number];

/** "interrupted" is saved for every early end. It is "(stopped)" only if the user pressed Stop, otherwise "(cut off)". */
export function savedStatus({ status, alive, stopRequested, heartbeatAt }: MessageRow): ChatMessage["status"] {
  if (status === "streaming") return alive ? "streaming" : "cut_off"; // no heartbeat any more: the server was cut off
  if (status === "interrupted" && heartbeatAt && !stopRequested) return "cut_off"; // no heartbeat ever: saved before M1
  return status;
}

export function toChatMessage(row: MessageRow, calls: ToolCallRow[]): ChatMessage {
  const status = savedStatus(row);
  const own = calls.filter((c) => c.messageId === row.id);
  const tools = own.map((c) => toToolItem(c, status === "streaming"));
  const message: ChatMessage = { id: row.id, role: row.role, content: row.content, status, tools };
  return status === "cut_off" ? { ...message, cutOff: whyCutOff(row, own) } : message;
}

/** All messages of a chat → the version on screen. A question that was edited also gets the ids of its versions (M2). */
export function toChatMessages(rows: MessageRow[], calls: ToolCallRow[], activeLeafId: string | null): ChatMessage[] {
  const linked = withParents(rows, activeLeafId);
  return activeLine(rows, activeLeafId).map((row) => {
    const versions = versionsOf(linked, row.id);
    const shown = toChatMessage(row, calls);
    return versions.length > 1 ? { ...shown, versions } : shown;
  });
}

/** Why a saved reply was cut off, worked out from what was saved with it (C13). */
function whyCutOff({ status, model, content }: MessageRow, calls: ToolCallRow[]): string {
  if (status === "streaming") return CUT_OFF_ACTED; // the server died before it could save which tools ran
  if (!model && !content && calls.length === 0) return NO_ANSWER; // the model is saved once one answers
  const acted = calls.some((c) => isAction(c.tool) && c.status !== "rejected" && c.status !== "pending_approval");
  return cutOffText(true, acted);
}

/** A saved tool call → what the card shows. A call still waiting for approval gets its Approve / Reject card back. */
function toToolItem({ id, tool, input, risk, status, display, error }: ToolCallRow, live: boolean): ToolItem {
  if (status === "pending_approval" && risk !== "read_only") {
    const summary = summarizeCall(tool, input as Record<string, unknown>, display);
    return { id, tool, status, display, approval: { risk, summary, input } };
  }
  if (status === "running" && live) return { id, tool, status, display }; // an approved call, running right now
  return { id, tool, display, ...savedToolState(status, error) }; // any other "running" shows as cut off (C8)
}
