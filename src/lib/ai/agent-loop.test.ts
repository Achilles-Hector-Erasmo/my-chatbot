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

const modelCalls = (tool: string, args: Record<string, unknown> = {}) => ({ functionCall: { id: "c1", name: tool, args } });

/** Runs the loop on the replies queued with modelReplies(). */
async function runLoop(tools: string[], getMode: () => Promise<ApprovalMode>, signal = new AbortController().signal) {
  const callTool = vi.fn().mockResolvedValue({ content: [{ type: "text", text: "{}" }] });
  const events: StreamEvent[] = [];
  const result = await runAgentLoop({
    contents: [],
    systemInstruction: "",
    messageId: "m1",
    getMode,
    session: { callTool } as unknown as McpSession,
    tools: tools.map((name) => ({ name }) as FunctionDeclaration),
    send: (event) => void events.push(event),
    signal,
  });
  return { result, callTool, asked: events.some((e) => e.type === "approval-required") };
}

/** The model asks for one tool, then (if the turn goes on) answers "Done." */
function run(tool: string, args: Record<string, unknown>, mode: ApprovalMode) {
  modelReplies(modelCalls(tool, args));
  modelReplies({ text: "Done." });
  return runLoop([tool], async () => mode);
}

beforeEach(() => {
  vi.mocked(openModelStream).mockReset();
  vi.restoreAllMocks();
});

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

describe("runAgentLoop and a mode changed mid-reply", () => {
  it("applies the new mode from the next step", async () => {
    modelReplies(modelCalls("tasks_create", { title: "First" }));
    modelReplies(modelCalls("tasks_create", { title: "Second" }));
    const getMode = vi.fn<() => Promise<ApprovalMode>>().mockResolvedValueOnce("allow_all").mockResolvedValueOnce("ask");
    const { result, callTool } = await runLoop(["tasks_create"], getMode);
    expect(callTool).toHaveBeenCalledOnce();
    expect(callTool.mock.calls[0][2]).toEqual({ title: "First" });
    expect(result.status).toBe("awaiting_approval");
    expect(result.toolCalls).toMatchObject([{ status: "succeeded" }, { status: "pending_approval", input: { title: "Second" } }]);
  });

  it("runs nothing when the mode can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    modelReplies(modelCalls("tasks_create", { title: "Test" }));
    const { result, callTool } = await runLoop(["tasks_create"], () => Promise.reject(new Error("database down")));
    expect(callTool).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "interrupted", toolCalls: [], error: { retryable: true } });
  });

  it("runs nothing when Stop is pressed while the mode is read", async () => {
    modelReplies(modelCalls("tasks_create", { title: "Test" }));
    const stop = new AbortController();
    const getMode = async (): Promise<ApprovalMode> => {
      stop.abort();
      return "allow_all";
    };
    const { result, callTool } = await runLoop(["tasks_create"], getMode, stop.signal);
    expect(callTool).not.toHaveBeenCalled();
    expect(result).toMatchObject({ status: "interrupted", toolCalls: [] });
    expect(result.error).toBeUndefined();
  });

  it("reads the mode once per step, and only for steps with calls", async () => {
    modelReplies(modelCalls("tasks_create", { title: "A" }), modelCalls("tasks_create", { title: "B" }));
    modelReplies({ text: "Done." });
    const getMode = vi.fn(async (): Promise<ApprovalMode> => "allow_all");
    const { callTool } = await runLoop(["tasks_create"], getMode);
    expect(callTool).toHaveBeenCalledTimes(2);
    expect(getMode).toHaveBeenCalledOnce(); // two calls, then a step without any

    modelReplies({ text: "Just text." });
    const unread = vi.fn(async (): Promise<ApprovalMode> => "allow_all");
    await runLoop(["tasks_create"], unread);
    expect(unread).not.toHaveBeenCalled();
  });
});
