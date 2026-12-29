import "server-only";
import type { Content, FunctionCall, FunctionDeclaration, Part } from "@google/genai";
import { INTERRUPTED } from "@/components/chat/labels";
import type { toolCall } from "../db/schema";
import type { McpSession } from "../mcp/client";
import { summarizeCall, toDisplay } from "../mcp/display";
import { findDuplicate } from "../mcp/duplicate";
import { classifyRisk, needsApproval, type ApprovalMode } from "../mcp/policy";
import { serverOf } from "../mcp/registry";
import { findTarget } from "../mcp/target";
import { describeToolError, whyUnavailable } from "../mcp/tool-errors";
import { toolOutput } from "../mcp/tool-output";
import type { Send } from "../stream/encode";
import { isDailyLimit, isRetryable } from "./fallback";
import { openModelStream } from "./gemini";
import { appendParts, turnToContents } from "./history";
import { hitTimeLimit } from "./keep-alive";
import { pendingResponse } from "./pending";

// The agent loop, plan §5.3: ask the model → run the tools it asks for → give it the results → repeat.
// Phase 4: before a tool runs, the policy decides whether the user must approve it first. If so, the turn pauses.
// Never mcpToTool() / automatic function calling.
const MAX_TOOL_STEPS = 5;
const MAX_OUTPUT_CHARS = 20_000; // keeps one huge result from filling the model's context

// Why there is no answer, in the user's words.
const NO_ANSWER = "Gemini is overloaded and didn't answer in time. Try again in a few minutes.";
const BUSY = "The AI models are busy right now. Try again in a few minutes."; // every model, even after asking again
const QUOTA_USED = "Today's free Gemini requests are used up. They reset in the afternoon (3 or 4 PM in Manila)."; // midnight in California

export type ToolCallRecord = Omit<typeof toolCall.$inferInsert, "messageId" | "conversationId">;

/** What a tool needs to run: used by the loop, and by /api/tool-calls/[id] after an approval. */
export type ToolContext = {
  session: McpSession | null;
  tools: FunctionDeclaration[];
  send: Send;
  signal: AbortSignal;
};

type LoopArgs = ToolContext & {
  contents: Content[]; // the conversation before this turn
  systemInstruction: string;
  messageId: string;
  getMode: () => Promise<ApprovalMode>; // read again for each step, so changing the mode affects a reply already running
  resume?: { parts: Part[]; text: string; model: string | null }; // continue a paused turn instead of starting one
};

export type TurnResult = {
  status: "complete" | "interrupted" | "awaiting_approval";
  parts: Part[]; // the whole turn, including what came before a resume
  text: string;
  model: string | null;
  toolCalls: ToolCallRecord[]; // only the new ones
  error?: { message: string; retryable: boolean };
};

/** Runs one tool through MCP and reports it on the stream. Fills in the record; returns what Gemini gets back. */
export async function executeTool(ctx: ToolContext, record: ToolCallRecord): Promise<Record<string, unknown>> {
  const { session, tools, send, signal } = ctx;
  const { id, tool } = record;
  const input = record.input as Record<string, unknown>;
  record.status = "running";
  send({ type: "tool-start", toolCallId: id!, tool, input });

  let response: Record<string, unknown>;
  try {
    const server = serverOf(tool);
    const loaded = tools.some((t) => t.name === tool);
    if (!session || !server || !loaded) throw new Error(whyUnavailable({ connected: !!session, allowed: !!server }));

    const output = toolOutput(await session.callTool(server, tool, input, signal));
    const json = JSON.stringify(output);
    response = { output: json.length > MAX_OUTPUT_CHARS ? `${json.slice(0, MAX_OUTPUT_CHARS)}… (cut off)` : output };
    record.status = "succeeded";
    record.display = toDisplay(tool, output) ?? record.display ?? null; // no result card (a delete): keep naming the item
    send({ type: "tool-result", toolCallId: id!, ok: true, display: record.display });
  } catch (e) {
    const raw = (e instanceof Error ? e.message : String(e)).slice(0, 500); // for the server log and the 401 check
    // Check Stop first: the MCP SDK reports an aborted call as RequestTimeout, which would read "no answer in time".
    // The time limit is not the user's Stop, and the tool may still have done its work: say to check.
    const message = hitTimeLimit(signal) ? INTERRUPTED : signal.aborted ? "Stopped." : describeToolError(e);
    record.status = "failed";
    record.error = message;
    if (!signal.aborted) console.error(`[tool ${tool}]`, raw);
    if ((e as { code?: number }).code === 401 || raw.includes("HTTP 401")) send({ type: "reconnect-google" });
    send({ type: "tool-error", toolCallId: id!, message, retryable: true });
    response = { error: message }; // the model reads this and can explain it or try something else
  }
  record.completedAt = new Date();
  return response;
}

export async function runAgentLoop(args: LoopArgs): Promise<TurnResult> {
  const { contents, systemInstruction, messageId, getMode, resume, ...ctx } = args;
  const { send, signal, tools } = ctx;
  const parts: Part[] = [...(resume?.parts ?? [])]; // the whole turn: model parts and tool results, in order
  const toolCalls: ToolCallRecord[] = [];
  let step: Part[] = []; // what the model produced in the current step
  let text = resume?.text ?? "";
  let model = resume?.model ?? null;
  let asking = false; // waiting for a model's first chunk

  async function handleCall(call: FunctionCall, mode: ApprovalMode): Promise<Part> {
    const tool = call.name ?? "";
    const input = call.args ?? {};
    const risk = classifyRisk(tool, input);
    const record: ToolCallRecord = { id: crypto.randomUUID(), tool, input, risk, status: "running", createdAt: new Date() };
    toolCalls.push(record);

    let response: Record<string, unknown>;
    const known = tools.some((t) => t.name === tool); // unknown tools fail in executeTool, no card for them
    if (known && risk !== "read_only" && needsApproval(mode, risk, tool)) {
      record.status = "pending_approval";
      const display =
        tool === "tasks_create"
          ? await findDuplicate(ctx.session, input, signal) // the card warns if an open task has this name
          : await findTarget(ctx.session, tool, input, signal); // the card names the item, not just its id
      record.display = display; // saved with the call, so the card survives a reload
      send({ type: "approval-required", toolCallId: record.id!, tool, risk, summary: summarizeCall(tool, input, display), input, display });
      response = pendingResponse(record.id!);
    } else {
      response = await executeTool(ctx, record);
    }
    return { functionResponse: { id: call.id, name: tool, response } };
  }

  try {
    for (let i = 0; ; i++) {
      step = [];
      const allowCalls = i < MAX_TOOL_STEPS;
      asking = true;
      const opened = await openModelStream({
        contents: [...contents, ...turnToContents(parts)],
        systemInstruction,
        signal,
        tools,
        allowCalls,
        model: model ?? undefined,
        onWaiting: () => send({ type: "model-waiting" }),
      });
      asking = false;
      model = opened.model;
      if (opened.fellBackFrom) send({ type: "model-fallback", from: opened.fellBackFrom, to: opened.model });

      let gap = text ? "\n\n" : ""; // blank line between text from different steps
      for await (const chunk of opened.chunks) {
        const incoming = chunk.candidates?.[0]?.content?.parts ?? [];
        appendParts(step, incoming);
        for (const p of incoming) {
          if (!p.text || p.thought) continue;
          const delta = gap + p.text;
          gap = "";
          text += delta;
          send({ type: "text-delta", messageId, delta });
        }
      }

      const calls = allowCalls ? step.flatMap((p) => p.functionCall ?? []) : [];
      if (calls.length === 0) {
        parts.push(...step.filter((p) => !p.functionCall));
        return { status: "complete", parts, text, model, toolCalls };
      }

      const mode = await getMode(); // one value for the whole step. If this fails, none of its tools run
      signal.throwIfAborted(); // Stop pressed during that read
      const results = await Promise.all(calls.map((call) => handleCall(call, mode)));
      signal.throwIfAborted();
      parts.push(...step, ...results); // a call and its result are saved together: Gemini needs both
      step = [];

      // Something waits for the user: stop here. /api/tool-calls/[id] continues the turn after the decision.
      if (toolCalls.some((t) => t.status === "pending_approval")) {
        return { status: "awaiting_approval", parts, text, model, toolCalls };
      }
    }
  } catch (e) {
    parts.push(...step.filter((p) => !p.functionCall));
    for (const t of toolCalls) {
      // Their calls were just dropped from the turn, so they can never be approved: close them.
      if (t.status === "pending_approval") Object.assign(t, { status: "rejected", error: "Stopped.", completedAt: new Date() });
    }
    const result = { status: "interrupted" as const, parts, text, model, toolCalls };
    if (asking && hitTimeLimit(signal)) return { ...result, error: { message: NO_ANSWER, retryable: true } };
    if (signal.aborted) return result; // Stop, or the time limit in the middle of an answer: not an error
    console.error("[agent loop]", e);
    const message = isDailyLimit(e) ? QUOTA_USED : isRetryable(e) ? BUSY : "The model request failed.";
    return { ...result, error: { message, retryable: true } };
  }
}