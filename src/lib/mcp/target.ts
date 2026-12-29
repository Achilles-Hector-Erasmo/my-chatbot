import "server-only";
import type { ToolDisplay } from "../stream/types";
import { cleanTitle } from "../title";
import type { McpSession, ServerName } from "./client";
import { toolOutput } from "./tool-output";

// The item an approval card is about. A call has only its id, so look up the title and date first. S3.
export type Target = Extract<ToolDisplay, { kind: "target" }>;
type Item = Target["item"];

const LOOKUP_MS = 5_000; // the card waits for this, so keep it short

const ITEMS = new Map<string, Item>([
  ["update_event", "event"],
  ["delete_event", "event"],
  ["respond_to_event", "event"],
  ["tasks_update", "task"],
  ["tasks_delete", "task"],
  ["tasks_complete", "task"],
]);

type Lookup = { server: ServerName; tool: string; args: Record<string, unknown> };
const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/** The read-only call that finds the item, or null without a usable id.
 *  It names the server itself: tasks_get isn't on the registry's allowlist, so that Gemini never sees it. */
export function lookupFor(item: Item, input: Record<string, unknown>): Lookup | null {
  if (item === "task") {
    return isText(input.taskId) ? { server: "productivity", tool: "tasks_get", args: { taskId: input.taskId } } : null;
  }
  const { eventId, calendarId } = input;
  if (!isText(eventId)) return null;
  // calendarId goes along exactly as in the call, so both mean the same event.
  return { server: "calendar", tool: "get_event", args: calendarId === undefined ? { eventId } : { eventId, calendarId } };
}

const notFound = (item: Item): Target => ({ kind: "target", item, title: null });
const fields = (value: unknown) => (value ?? {}) as Record<string, unknown>; // the output is untrusted: any field may be missing
const titleOf = (value: unknown, blank: string) => (isText(value) && cleanTitle(value)) || blank;

/** The lookup's output → the item. Without an id, or for a cancelled (= deleted) event, it counts as not found. */
export function toTarget(item: Item, output: unknown): Target {
  if (item === "task") {
    const task = fields(fields(output).task);
    if (!isText(task.id)) return notFound(item);
    return { kind: "target", item, title: titleOf(task.title, "(untitled)"), when: isText(task.due) ? task.due : undefined };
  }
  const event = fields(output);
  if (!isText(event.id) || event.status === "cancelled") return notFound(item);
  const start = fields(event.start);
  const when = start.dateTime ?? start.date;
  return {
    kind: "target",
    item,
    title: titleOf(event.summary, "(no title)"),
    when: isText(when) ? when : undefined,
    series: Array.isArray(event.recurrence) && event.recurrence.length > 0 ? true : undefined,
  };
}

/** Looks up the item a call would change. null = the tool changes no existing item. Never throws: a lookup that
 *  fails, or takes longer than limitMs, gives title null, and the card says so. */
export async function findTarget(
  session: McpSession | null,
  tool: string,
  input: Record<string, unknown>,
  signal: AbortSignal,
  limitMs?: number,
): Promise<Target | null> {
  const item = ITEMS.get(tool);
  if (!item) return null;
  const lookup = lookupFor(item, input);
  return lookup ? toTarget(item, await lookUp(session, lookup, signal, limitMs)) : notFound(item);
}

/** The output of one read-only call made before a card is shown (also for duplicate.ts). Never throws:
 *  null = it failed, was stopped, or took longer than limitMs. */
export async function lookUp(session: McpSession | null, lookup: Lookup, signal: AbortSignal, limitMs = LOOKUP_MS): Promise<unknown> {
  if (!session || signal.aborted) return null;

  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(new Error("no answer in time")), limitMs);
  const ended = AbortSignal.any([signal, limit.signal]);
  // callTool may first connect, which ignores the signal, so don't wait for callTool alone.
  const gaveUp = new Promise<null>((resolve) => ended.addEventListener("abort", () => resolve(null), { once: true }));
  try {
    const result = await Promise.race([session.callTool(lookup.server, lookup.tool, lookup.args, ended), gaveUp]);
    if (!result) throw ended.reason;
    return toolOutput(result);
  } catch (e) {
    if (!signal.aborted) console.error(`[lookup ${lookup.tool}]`, (e instanceof Error ? e.message : String(e)).slice(0, 500));
    return null;
  } finally {
    clearTimeout(timer);
  }
}
