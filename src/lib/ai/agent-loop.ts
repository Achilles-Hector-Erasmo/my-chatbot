import "server-only";
import type { Content, Part } from "@google/genai";
import type { Send } from "../stream/encode";
import { isOverloaded, isRateLimited, openModelStream } from "./gemini";
import { appendParts, visibleText } from "./history";

// The agent loop, plan §5.3. Phase 2: ONE model call, no tools.
// Phase 3 adds the tool steps (max 5) inside this function. Never mcpToTool() / automatic function calling.

type LoopArgs = {
  contents: Content[];
  systemInstruction: string;
  messageId: string;
  send: Send;
  signal: AbortSignal;
};

export type TurnResult = {
  status: "complete" | "interrupted";
  parts: Part[];
  text: string;
  model: string | null;
  error?: { message: string; retryable: boolean };
};

export async function runAgentLoop({ contents, systemInstruction, messageId, send, signal }: LoopArgs): Promise<TurnResult> {
  const parts: Part[] = [];
  let model: string | null = null;

  try {
    const opened = await openModelStream({ contents, systemInstruction, signal });
    model = opened.model;
    if (opened.fellBackFrom) send({ type: "model-fallback", from: opened.fellBackFrom, to: opened.model });

    for await (const chunk of opened.chunks) {
      const incoming = chunk.candidates?.[0]?.content?.parts ?? [];
      appendParts(parts, incoming);
      for (const p of incoming) {
        if (p.text && !p.thought) send({ type: "text-delta", messageId, delta: p.text });
      }
    }
    return { status: "complete", parts, text: visibleText(parts), model };
  } catch (e) {
    const result = { status: "interrupted" as const, parts, text: visibleText(parts), model };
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