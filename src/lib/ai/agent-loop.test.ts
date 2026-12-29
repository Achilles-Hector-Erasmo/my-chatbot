import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FunctionDeclaration } from "@google/genai";
import { INTERRUPTED } from "@/components/chat/labels";
import type { McpSession } from "../mcp/client";
import type { ApprovalMode } from "../mcp/policy";
import type { StreamEvent } from "../stream/types";
import { executeTool, runAgentLoop, type ToolCallRecord } from "./agent-loop";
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

/** Runs the loop on the replies queued with modelReplies(). callTool answers every MCP call, lookups included. */
async function runLoop(
  tools: string[],
  getMode: () => Promise<ApprovalMode>,
  signal = new AbortController().signal,
  callTool = vi.fn().mockResolvedValue({ content: [{ type: "text", text: "{}" }] }),
) {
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
  return { result, callTool, events, asked: events.some((e) => e.type === "approval-required") };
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
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {})); // the fake session finds no task

  it.each([
    ["tasks_delete", { taskId: "t1" }, "ask"],
    ["tasks_delete", { taskId: "t1" }, "smart"], // low risk: asks only because the loop passes the tool's name
    ["discord_post", { channel: "team-updates", text: "Hi" }, "smart"],
  ] as [string, Record<string, unknown>, ApprovalMode][])("%s %j in %s waits for approval and doesn't run", async (tool, args, mode) => {
    const { result, callTool, asked } = await run(tool, args, mode);
    expect(asked).toBe(true);
    expect(callTool.mock.calls.map((c) => c[1])).toEqual(tool === "tasks_delete" ? ["tasks_get"] : []); // only the read-only lookup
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

describe("runAgentLoop and deletes", () => {
  const deletes = [
    { tool: "tasks_delete", args: { taskId: "t1" }, lookup: "tasks_get", server: "productivity" },
    { tool: "delete_event", args: { eventId: "e1" }, lookup: "get_event", server: "calendar" },
  ];

  it.each(deletes)("runs $tool once, without a card, in Allow all", async ({ tool, args, server }) => {
    const { result, callTool, asked } = await run(tool, args, "allow_all");
    expect(asked).toBe(false);
    expect(callTool).toHaveBeenCalledExactlyOnceWith(server, tool, args, expect.any(AbortSignal));
    expect(result).toMatchObject({ status: "complete", toolCalls: [{ tool, status: "succeeded" }] });
  });

  it.each(deletes.flatMap((d) => (["ask", "smart"] as const).map((mode) => ({ ...d, mode }))))(
    "asks before $tool in $mode, after only the lookup",
    async ({ tool, args, lookup, server, mode }) => {
      vi.spyOn(console, "error").mockImplementation(() => {}); // the fake session finds no item
      const { result, callTool, asked } = await run(tool, args, mode);
      expect(asked).toBe(true);
      expect(callTool).toHaveBeenCalledExactlyOnceWith(server, lookup, args, expect.any(AbortSignal));
      expect(result).toMatchObject({ status: "awaiting_approval", toolCalls: [{ tool, status: "pending_approval" }] });
    },
  );

  // Google may answer a delete with the whole event: the card must keep the item, not show that event as alive.
  it.each([
    ["tasks_delete", { taskId: "t1" }, { deleted: "t1" }],
    ["delete_event", { eventId: "e1" }, { id: "e1", summary: "Test S3", start: { date: "2026-12-29" } }],
  ])("keeps the item's name after an approved %s", async (tool, input, structuredContent) => {
    const display = { kind: "target", item: tool === "tasks_delete" ? "task" : "event", title: "Test S3", when: "2026-12-29" };
    const session = { callTool: vi.fn().mockResolvedValue({ content: [], structuredContent }) } as unknown as McpSession;
    const record = { id: "c1", tool, input, risk: "low", status: "running", display } as ToolCallRecord;
    await executeTool({ session, tools: [{ name: tool }], send: vi.fn(), signal: new AbortController().signal }, record);
    expect(record).toMatchObject({ status: "succeeded", display });
  });
});

describe("runAgentLoop and a mode changed mid-reply", () => {
  it("applies the new mode from the next step", async () => {
    modelReplies(modelCalls("tasks_create", { title: "First" }));
    modelReplies(modelCalls("tasks_create", { title: "Second" }));
    const getMode = vi.fn<() => Promise<ApprovalMode>>().mockResolvedValueOnce("allow_all").mockResolvedValueOnce("ask");
    const { result, callTool } = await runLoop(["tasks_create"], getMode);
    expect(callTool.mock.calls.map((c) => c.slice(1, 3))).toEqual([
      ["tasks_create", { title: "First" }],
      ["tasks_same_name", { title: "Second" }], // only the read-only check for the second card
    ]);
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

describe("runAgentLoop and the item on the card", () => {
  const ask = async (): Promise<ApprovalMode> => "ask";
  const milk = { kind: "target", item: "task", title: "Buy milk", when: "2026-12-30" };
  const finds = () =>
    vi.fn(async (_server: string, _tool: string, { taskId }: { taskId: string }) => ({
      content: [],
      structuredContent: { task: { id: taskId, title: "Buy milk", due: "2026-12-30" } },
    }));

  it("names the item on the card and saves it with the call", async () => {
    modelReplies(modelCalls("tasks_complete", { taskId: "t1" }));
    const { result, events, callTool } = await runLoop(["tasks_complete"], ask, undefined, finds());
    expect(callTool).toHaveBeenCalledExactlyOnceWith("productivity", "tasks_get", { taskId: "t1" }, expect.any(AbortSignal));
    expect(events).toMatchObject([
      { type: "approval-required", summary: 'Mark "Buy milk" (due Wed, Dec 30, 2026) as completed', input: { taskId: "t1" }, display: milk },
    ]);
    expect(result.toolCalls).toMatchObject([{ status: "pending_approval", display: milk }]);
  });

  it("still asks when the lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    modelReplies(modelCalls("tasks_complete", { taskId: "t1" }));
    const { result, events } = await runLoop(["tasks_complete"], ask, undefined, vi.fn().mockRejectedValue(new Error("down")));
    expect(events).toMatchObject([
      { type: "approval-required", summary: expect.stringContaining("couldn't be looked up"), display: { kind: "target", title: null } },
    ]);
    expect(result.status).toBe("awaiting_approval");
  });

  it("sends no item for a tool that changes none", async () => {
    modelReplies(modelCalls("create_draft", { subject: "Test" }));
    const { events, callTool } = await runLoop(["create_draft"], ask);
    expect(events).toMatchObject([{ type: "approval-required", display: null }]);
    expect(callTool).not.toHaveBeenCalled();
  });

  it("says when open tasks already have the new task's name, and saves that with the call", async () => {
    modelReplies(modelCalls("tasks_create", { title: "Buy milk" }));
    const answer = vi.fn().mockResolvedValue({ content: [], structuredContent: { count: 2, due: "2026-12-30" } });
    const { result, events, callTool } = await runLoop(["tasks_create"], ask, undefined, answer);
    const display = { kind: "duplicate", count: 2, due: "2026-12-30" };
    expect(callTool.mock.calls.map((c) => c.slice(0, 3))).toEqual([["productivity", "tasks_same_name", { title: "Buy milk" }]]); // nothing created yet
    expect(events).toMatchObject([{ type: "approval-required", summary: 'Create the task "Buy milk"', display }]);
    expect(result.toolCalls).toMatchObject([{ status: "pending_approval", input: { title: "Buy milk" }, display }]);
  });

  it("still asks, without a warning, when that check fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    modelReplies(modelCalls("tasks_create", { title: "Buy milk" }));
    const { result, events } = await runLoop(["tasks_create"], ask, undefined, vi.fn().mockRejectedValue(new Error("down")));
    expect(events).toMatchObject([{ type: "approval-required", summary: 'Create the task "Buy milk"', display: null }]);
    expect(result.status).toBe("awaiting_approval");
  });

  it.each(["smart", "allow_all"] as const)("doesn't check for the same name in %s, which shows no card", async (mode) => {
    const { callTool } = await run("tasks_create", { title: "Buy milk" }, mode);
    expect(callTool.mock.calls.map((c) => c[1])).toEqual(["tasks_create"]);
  });

  it("looks nothing up when no approval is needed", async () => {
    modelReplies(modelCalls("tasks_complete", { taskId: "t1" }));
    modelReplies({ text: "Done." });
    const { callTool } = await runLoop(["tasks_complete"], async () => "allow_all", undefined, finds());
    expect(callTool.mock.calls.map((c) => c[1])).toEqual(["tasks_complete"]);
  });

  it("looks up several calls at the same time", async () => {
    modelReplies(modelCalls("tasks_complete", { taskId: "t1" }), modelCalls("tasks_complete", { taskId: "t2" }));
    let started = 0;
    let release = () => {};
    const both = new Promise<void>((resolve) => (release = resolve));
    const find = finds();
    const callTool = vi.fn(async (...args: Parameters<typeof find>) => {
      if (++started === 2) release();
      await both; // one after the other would never get past this
      return find(...args);
    });
    const { result } = await runLoop(["tasks_complete"], ask, undefined, callTool);
    expect(result.toolCalls).toMatchObject([{ display: milk }, { display: milk }]);
  });

  it("closes the call when Stop is pressed during the lookup", async () => {
    modelReplies(modelCalls("tasks_complete", { taskId: "t1" }));
    const stop = new AbortController();
    const callTool = vi.fn(() => {
      stop.abort();
      return new Promise<never>(() => {});
    });
    const { result } = await runLoop(["tasks_complete"], ask, stop.signal, callTool);
    expect(callTool).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ status: "interrupted", parts: [], toolCalls: [{ status: "rejected", error: "Stopped." }] });
  });

  it("saves a tool cut off by the time limit as one to check, not as stopped", async () => {
    modelReplies(modelCalls("tasks_complete", { taskId: "t1" }));
    const limit = new AbortController();
    const callTool = vi.fn(async () => {
      limit.abort(new DOMException("limit", "TimeoutError"));
      throw new Error("aborted");
    });
    const { result } = await runLoop(["tasks_complete"], async () => "allow_all", limit.signal, callTool);
    expect(result).toMatchObject({ status: "interrupted", toolCalls: [{ status: "failed", error: INTERRUPTED }] });
    expect(result.error).toBeUndefined();
  });

  // After an approval, /api/tool-calls/[id] runs the saved call, which carries the item.
  it.each([
    ["shows the result card instead of the item", { task: { id: "t1", title: "Buy milk", status: "completed" } }, { kind: "tasks" }],
    ["keeps the item when there is no result card", {}, milk],
  ])("%s", async (_name, structuredContent, display) => {
    const send = vi.fn();
    const session = { callTool: vi.fn().mockResolvedValue({ content: [], structuredContent }) } as unknown as McpSession;
    const record = { id: "c1", tool: "tasks_complete", input: { taskId: "t1" }, risk: "low", status: "running", display: milk } as ToolCallRecord;
    await executeTool({ session, tools: [{ name: "tasks_complete" }], send, signal: new AbortController().signal }, record);
    expect(record).toMatchObject({ status: "succeeded", display });
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: "tool-result", display: expect.objectContaining(display) }));
  });

  it("keeps the item when the approved call fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const session = { callTool: vi.fn().mockRejectedValue(new Error("HTTP 500")) } as unknown as McpSession;
    const record = { id: "c1", tool: "tasks_complete", input: { taskId: "t1" }, risk: "low", status: "running", display: milk } as ToolCallRecord;
    await executeTool({ session, tools: [{ name: "tasks_complete" }], send: vi.fn(), signal: new AbortController().signal }, record);
    expect(record).toMatchObject({ status: "failed", display: milk });
  });
});

describe("runAgentLoop without an answer from Gemini", () => {
  const failsWith = (e: unknown) => vi.mocked(openModelStream).mockRejectedValueOnce(e);
  const status = (code: number, message = "x") => Object.assign(new Error(message), { status: code });
  const ask = async () => "ask" as const;

  it("tells the browser that the models are being asked again", async () => {
    vi.mocked(openModelStream).mockImplementationOnce(async ({ onWaiting }) => {
      onWaiting?.();
      return { model: "fake", chunks: chunks([{ text: "Hi" }]) } as never;
    });
    const { events, result } = await runLoop([], ask);
    expect(events.map((e) => e.type)).toEqual(["model-waiting", "text-delta"]);
    expect(result.status).toBe("complete");
  });

  it.each([
    ["busy", status(503), /busy right now/],
    ["out of today's quota", status(429, "GenerateRequestsPerDay"), /used up/],
    ["refused", status(400), /request failed/],
  ])("says why: %s", async (_name, error, message) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failsWith(error);
    expect((await runLoop([], ask)).result.error).toEqual({ message: expect.stringMatching(message), retryable: true });
  });

  it("says Gemini was overloaded when the time limit ends the wait, but not when Stop does", async () => {
    failsWith(new Error("aborted"));
    const limit = await runLoop([], ask, AbortSignal.abort(new DOMException("limit", "TimeoutError")));
    expect(limit.result.error?.message).toMatch(/overloaded/);
    failsWith(new Error("aborted"));
    expect((await runLoop([], ask, AbortSignal.abort())).result.error).toBeUndefined();
  });

  it("says nothing about Gemini when the time limit cuts an answer that had begun", async () => {
    const limit = new AbortController();
    vi.mocked(openModelStream).mockResolvedValueOnce({
      model: "fake",
      chunks: (async function* () {
        yield { candidates: [{ content: { parts: [{ text: "Hel" }] } }] };
        limit.abort(new DOMException("limit", "TimeoutError"));
        throw new Error("aborted");
      })(),
    } as never);
    const { result } = await runLoop([], ask, limit.signal);
    expect(result).toMatchObject({ status: "interrupted", text: "Hel" });
    expect(result.error).toBeUndefined();
  });
});
