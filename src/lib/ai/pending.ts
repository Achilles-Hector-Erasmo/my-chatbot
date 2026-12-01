import type { Part } from "@google/genai";

// Paused tool calls, plan
/* Gemini needs every functionCall to be followed by a functionResponse. 
   While a call waits for approval, its slot holds a placeholder result instead.
   So the saved turn is always valid history, even if the user never decides.
*/
const KEY = "awaitingApproval";

/** The placeholder result for a tool call that waits for approval. */
export function pendingResponse(toolCallId: string) {
  return { error: "Not run yet: waiting for the user to approve or reject it.", [KEY]: toolCallId };
}

/** Swaps the placeholder of one tool call for its real result. Everything else stays as it was. */
export function resolvePending(parts: Part[], toolCallId: string, response: Record<string, unknown>): Part[] {
  return parts.map((p) =>
    p.functionResponse?.response?.[KEY] === toolCallId ? { functionResponse: { ...p.functionResponse, response } } : p,
  );
}

/** True while any tool call in these parts still waits for a decision. */
export function hasPending(parts: Part[]): boolean {
  return parts.some((p) => p.functionResponse?.response?.[KEY] !== undefined);
}