import "server-only";
import type { Content, FunctionCall, FunctionDeclaration, Part } from "@google/genai";
import type { toolCall } from "../db/schema";
import type { McpSession } from "../mcp/client";
import { toDisplay } from "../mcp/display";
import { serverOf } from "../mcp/registry";
import type { Send } from "../stream/encode";
import { isOverloaded, isRateLimited, openModelStream } from "./gemini";
import { appendParts, turnToContents } from "./history";

// The agent loop, plan §5.3: ask the model → run the tools it asks for → give it the results → repeat.
// Phase 3: read-only tools, no approvals. Never mcpToTool() / automatic function calling.
const MAX_TOOL_STEPS = 5;
const MAX_OUTPUT_CHARS = 20_000; // keeps one huge result from filling the model's context

type LoopArgs = {
  contents: Content[];
  systemInstruction: string;
  messageId: string;
  send: Send;
  signal: AbortSignal;
  session: McpSession | null;
  tools: FunctionDeclaration[];
};

type ToolCallRecord = Omit<typeof toolCall.$inferInsert, "messageId" | "conversationId">;

export type TurnResult = {
  status: "complete" | "interrupted";
  parts: Part[];
  text: string;
  model: string | null;
  toolCalls: ToolCallRecord[];
  error?: { message: string; retryable: boolean };
};

export async function runAgentLoop(args: LoopArgs): Promise<TurnResult> {
  const { contents, systemInstruction, messageId, send, signal, session, tools } = args;
  const parts: Part[] = []; // the whole turn: model parts and tool results, in order
  const toolCalls: ToolCallRecord[] = [];
  let step: Part[] = []; // what the model produced in the current step
  let text = "";
  let model: string | null = null;

  async function runTool(call: FunctionCall): Promise<Part> {
    const id = crypto.randomUUID();
    const tool = call.name ?? "";
    const input = call.args ?? {};
    const record: ToolCallRecord = { id, tool, input, risk: "read_only", status: "running", createdAt: new Date() };
    toolCalls.push(record);
    send({ type: "tool-start", toolCallId: id, tool, input });

    let response: Record<string, unknown>;
    try {
      const server = tools.some((t) => t.name === tool) ? serverOf(tool) : undefined;
      if (!session || !server) throw new Error(`Unknown tool: ${tool}`);

      const result = await session.callTool(server, tool, input, signal);
      const resultText = result.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
      if (result.isError) throw new Error(resultText || "The tool reported an error."); // MCP: HTTP 200 + isError

      const output = result.structuredContent ?? parseJson(resultText);
      const json = JSON.stringify(output);
      response = { output: json.length > MAX_OUTPUT_CHARS ? `${json.slice(0, MAX_OUTPUT_CHARS)}… (cut off)` : output };
      record.status = "succeeded";
      record.display = toDisplay(tool, output);
      send({ type: "tool-result", toolCallId: id, ok: true, display: record.display });
    } catch (e) {
      const message = signal.aborted ? "Stopped." : (e instanceof Error ? e.message : String(e)).slice(0, 500);
      record.status = "failed";
      record.error = message;
      if (!signal.aborted) console.error(`[tool ${tool}]`, message);
      if ((e as { code?: number }).code === 401 || message.includes("HTTP 401")) send({ type: "reconnect-google" });
      send({ type: "tool-error", toolCallId: id, message, retryable: true });
      response = { error: message }; // the model reads this and can explain it or try something else
    }
    record.completedAt = new Date();
    return { functionResponse: { id: call.id, name: tool, response } };
  }

  try {
    for (let i = 0; ; i++) {
      step = [];
      const allowCalls = i < MAX_TOOL_STEPS;
      const opened = await openModelStream({
        contents: [...contents, ...turnToContents(parts)],
        systemInstruction,
        signal,
        tools,
        allowCalls,
        model: model ?? undefined,
      });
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

      const results = await Promise.all(calls.map(runTool));
      signal.throwIfAborted();
      parts.push(...step, ...results); // a call and its result are saved together: Gemini needs both
      step = [];
    }
  } catch (e) {
    parts.push(...step.filter((p) => !p.functionCall));
    const result = { status: "interrupted" as const, parts, text, model, toolCalls };
    if (signal.aborted) return result; // user pressed Stop: not an error
    console.error("[agent loop]", e);
    return {
      ...result,
      error: isRateLimited(e)
        ? { message: "Gemini is rate-limited right now. Try again in a minute.", retryable: true }
        : isOverloaded(e)
          ? { message: "Gemini is overloaded right now. Try again in a minute.", retryable: true }
          : { message: "The model request failed.", retryable: true },
    };
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { text };
  }
}