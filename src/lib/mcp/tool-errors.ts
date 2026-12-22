// Why a tool call failed, in words the user (and Gemini, which reads the same text) can act on. C8.
// Shown after the tool's name on its card, e.g. "Tasks: not available right now. Try again in a minute."
// Pure, so it can be tested without MCP servers.
import { ErrorCode } from "@modelcontextprotocol/sdk/types.js";

export const NO_GOOGLE = "Google isn't connected. Sign out and sign in again.";
export const NOT_ALLOWED = "not available in this app.";
export const NOT_LOADED = "not available right now. Try again in a minute.";
export const TIMED_OUT = "no answer in time. Try again in a minute.";

/** The tool can't run: no Google session, not on our allowlist, or its server didn't list it this time. */
export function whyUnavailable({ connected, allowed }: { connected: boolean; allowed: boolean }): string {
  if (!connected) return NO_GOOGLE; // every server, ours included, needs the user's Google token
  if (!allowed) return NOT_ALLOWED; // e.g. a tool name the model made up
  return NOT_LOADED; // allowed, but its server failed to answer tools/list (or Discord isn't set up)
}

/** A call that ran and failed. The MCP SDK's timeout reads "MCP error -32001: Request timed out", so say it plainly. */
export function describeToolError(e: unknown): string {
  if ((e as { code?: unknown })?.code === ErrorCode.RequestTimeout) return TIMED_OUT;
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}
