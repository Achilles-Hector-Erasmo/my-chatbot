import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FunctionDeclaration } from "@google/genai";
import type { McpSession } from "../mcp/client";
import type { ApprovalMode } from "../mcp/policy";
import type { StreamEvent } from "../stream/types";
import { runAgentLoop } from "./agent-loop";
import { openModelStream } from "./gemini";

// policy.test.ts checks the rules. This checks that the loop obeys them: a call that needs approval must not run.
// Gemini and the MCP session are fakes, so nothing leaves this machine.
vi.mock("./gemini", () => ({ openModelStream: vi.fn() }));

async function* chunks(parts: unknown[]) {
  yield { candidates: [{ content: { parts } }] };
}
const modelReplies = (...parts: unknown[]) =>
  vi.mocked(openModelStream).mockResolvedValueOnce({ model: "fake", chunks: chunks(parts) } as never);

/** The model asks for one tool, then (if the turn goes on) answers "Done." */
async function run(tool: string, args: Record<string, unknown>, mode: ApprovalMode) {
  modelReplies({ functionCall: { id: "c1", name: tool, args } });
  modelReplies({ text: "Done." });
  const callTool = vi.fn().mockResolvedValue({ content: [{ type: "text", text: "{}" }] });
  const events: StreamEvent[] = [];
  const result = await runAgentLoop({
    contents: [],
    systemInstruction: "",
    messageId: "m1",
    mode,
    session: { callTool } as unknown as McpSession,
    tools: [{ name: tool } as FunctionDeclaration],
    send: (event) => void events.push(event),
    signal: new AbortController().signal,
  });
  return { result, callTool, asked: events.some((e) => e.type === "approval-required") };
}

beforeEach(() => void vi.mocked(openModelStream).mockReset());

describe("runAgentLoop and approvals", () => {
  it.each([
    ["tasks_delete", { taskId: "t1" }, "ask"],
    ["tasks_delete", { taskId: "t1" }, "smart"], // low risk: asks only because the loop passes the tool's name
    ["discord_post", { channel: "team-updates", text: "Hi" }, "smart"],
  ] as [string, Record<string, unknown>, ApprovalMode][])("%s %j in %s waits for approval and doesn't run", async (tool, args, mode) => {
    const { result, callTool, asked } = await run(tool, args, mode);
    expect(asked).toBe(true);
    expect(callTool).not.toHaveBeenCalled();
    expect(result.status).toBe("awaiting_approval");
    expect(result.toolCalls).toMatchObject([{ tool, status: "pending_approval" }]);
  });

  it("runs a low-risk change without asking in Smart", async () => {
    const { result, callTool, asked } = await run("tasks_create", { title: "Test" }, "smart");
    expect(asked).toBe(false);
    expect(callTool).toHaveBeenCalledOnce();
    expect(result.status).toBe("complete");
  });
});
