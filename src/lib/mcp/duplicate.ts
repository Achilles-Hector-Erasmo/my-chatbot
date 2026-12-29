import "server-only";
import type { ToolDisplay } from "../stream/types";
import { visibleText } from "../title";
import type { McpSession } from "./client";
import { lookUp } from "./target";

// Before the card for a new task: does an open task with that name exist already? C14.
export type Duplicate = Extract<ToolDisplay, { kind: "duplicate" }>;

/** The lookup's output → what the card warns about. null = no such task, or an output that can't be read. */
export function toDuplicate(output: unknown): Duplicate | null {
  const { count, due } = (output ?? {}) as Record<string, unknown>;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1) return null;
  return { kind: "duplicate", count, due: typeof due === "string" && due ? due : undefined };
}

/** Looks for open tasks with the new task's name. Never throws, and gives null when the check fails or takes too long:
 *  then the card asks as usual, without a warning. */
export async function findDuplicate(
  session: McpSession | null,
  input: Record<string, unknown>,
  signal: AbortSignal,
  limitMs?: number,
): Promise<Duplicate | null> {
  const { title } = input;
  if (typeof title !== "string" || !visibleText(title)) return null;
  // Like tasks_get, this tool isn't on the registry's allowlist, so Gemini never sees it.
  return toDuplicate(await lookUp(session, { server: "productivity", tool: "tasks_same_name", args: { title } }, signal, limitMs));
}
