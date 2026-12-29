import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { executeTool, runAgentLoop } from "@/lib/ai/agent-loop";
import { pendingResponse } from "@/lib/ai/pending";
import { claimToolCall, finishTurn, getConversation, interruptTurn, listMessages, pauseTurn, renewTurn, resumeTurn, settleToolCall } from "@/lib/db/queries";
import { POST } from "./route";

// What this route hands to the agent loop. The loop, the database, Google and MCP are fakes: nothing leaves this machine.
const { after } = vi.hoisted(() => ({ after: vi.fn() }));
vi.mock("next/server", () => ({ after })); // the real one only works inside a Next.js request
vi.mock("@/lib/session", () => ({ getUser: async () => ({ id: "u1", name: "Test" }) }));
vi.mock("@/lib/google", () => ({ getGoogleToken: async () => "token" }));
vi.mock("@/lib/mcp/client", () => ({ createMcpSession: () => ({ close: async () => {} }) }));
vi.mock("@/lib/mcp/registry", () => ({ loadTools: async () => [] }));
vi.mock("@/lib/ai/agent-loop", () => ({ runAgentLoop: vi.fn(), executeTool: vi.fn(async () => ({ output: {} })) }));
vi.mock("@/lib/db/queries", () => ({
  claimToolCall: vi.fn(),
  getConversation: vi.fn(),
  interruptTurn: vi.fn(async () => {}),
  pauseTurn: vi.fn(async () => {}),
  renewTurn: vi.fn(async () => "ok"),
  resumeTurn: vi.fn(),
  listMessages: vi.fn(async () => [{ id: "m1", parentId: null, role: "assistant", content: "", parts: [], status: "awaiting_approval" }]),
  finishTurn: vi.fn(async () => true),
  settleToolCall: vi.fn(),
  touchConversation: vi.fn(),
}));

const CALL = "22222222-2222-4222-8222-222222222222";
const chat = (approvalMode: string) => ({ id: "chat1", title: "Test", approvalMode, activeLeafId: "m1" }) as never;

function post(signal?: AbortSignal) {
  const request = new Request(`http://localhost/api/tool-calls/${CALL}`, { method: "POST", body: JSON.stringify({ decision: "approve" }), signal });
  return POST(request, { params: Promise.resolve({ id: CALL }) });
}
/** Approves the waiting call and reads the whole reply stream. */
const approve = async () => (await post()).text();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getConversation).mockReset().mockResolvedValue(chat("allow_all"));
  vi.mocked(claimToolCall).mockResolvedValue({ id: CALL, messageId: "m1", conversationId: "chat1" } as never);
  vi.mocked(resumeTurn).mockResolvedValue("Before. ");
  vi.mocked(settleToolCall).mockResolvedValue({ id: "m1", content: "", parts: [], model: null } as never);
  vi.mocked(runAgentLoop).mockResolvedValue({ status: "complete", parts: [], text: "Done.", model: "fake", toolCalls: [] });
});

describe("POST /api/tool-calls/[id] and the approval mode", () => {
  it("reads the mode again each time the loop asks, and says ask once the chat is gone", async () => {
    await approve();
    const { getMode } = vi.mocked(runAgentLoop).mock.calls[0][0];
    expect(await getMode()).toBe("allow_all");
    vi.mocked(getConversation).mockResolvedValue(chat("smart"));
    expect(await getMode()).toBe("smart");
    vi.mocked(getConversation).mockResolvedValue(null as never);
    expect(await getMode()).toBe("ask");
    expect(getConversation).toHaveBeenLastCalledWith("u1", "chat1"); // only the user's own chat
  });
});

describe("POST /api/tool-calls/[id] and the history for Gemini", () => {
  const row = (id: string, parentId: string | null, role = "user") => ({ id, parentId, role, content: id, parts: null });
  const history = async () => {
    await approve();
    return vi.mocked(runAgentLoop).mock.calls[0][0].contents.map((c) => c.parts?.[0].text);
  };

  it("holds only the version the approval is in, also when another one is on screen", async () => {
    vi.mocked(getConversation).mockResolvedValue({ ...(chat("ask") as object), activeLeafId: "a2b" } as never);
    vi.mocked(listMessages).mockResolvedValueOnce([
      row("q1", null), row("a1", "q1", "assistant"),
      row("q2", "a1"), row("m1", "q2", "assistant"),
      row("q2b", "a1"), row("a2b", "q2b", "assistant"),
    ] as never);
    expect(await history()).toEqual(["q1", "a1", "q2"]);
  });

  it("holds every earlier message in a chat from before M2", async () => {
    vi.mocked(getConversation).mockResolvedValue({ ...(chat("ask") as object), activeLeafId: null } as never);
    vi.mocked(listMessages).mockResolvedValueOnce([
      row("q1", null), row("a1", null, "assistant"), row("q2", null), row("m1", null, "assistant"),
    ] as never);
    expect(await history()).toEqual(["q1", "a1", "q2"]);
  });
});

describe("POST /api/tool-calls/[id] without the browser", () => {
  it("marks the reply as running before the tool runs, and sends its id first", async () => {
    const first = JSON.parse((await approve()).split("\n")[0]);
    expect(first).toEqual({ type: "start", messageId: "m1" });
    expect(vi.mocked(resumeTurn).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(executeTool).mock.invocationCallOrder[0]);
  });

  it("runs nothing when the call was already decided", async () => {
    vi.mocked(claimToolCall).mockResolvedValue(null as never);
    expect((await post()).status).toBe(404);
    expect(resumeTurn).not.toHaveBeenCalled();
    expect(executeTool).not.toHaveBeenCalled();
  });

  it("pauses again while another card waits", async () => {
    const parts = [{ functionResponse: { name: "tasks_create", response: pendingResponse("other") } }];
    vi.mocked(settleToolCall).mockResolvedValue({ id: "m1", content: "", parts, model: null } as never);
    expect(await approve()).toContain('"status":"awaiting_approval"');
    expect(pauseTurn).toHaveBeenCalledWith("m1");
    expect(runAgentLoop).not.toHaveBeenCalled();
  });

  it("ends the reply when the turn breaks", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(settleToolCall).mockRejectedValue(new Error("database down"));
    expect(await approve()).toContain('"type":"error"');
    expect(interruptTurn).toHaveBeenCalledWith("m1");
  });

  describe("with a clock", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("finishes and saves the reply after the tab closes", async () => {
      let toolDone!: () => void;
      vi.mocked(executeTool).mockImplementationOnce(async ({ signal }) => {
        await new Promise<void>((resolve) => (toolDone = resolve));
        return { output: signal.aborted ? "aborted" : "ok" };
      });
      const tab = new AbortController();
      const res = await post(tab.signal);
      await vi.advanceTimersByTimeAsync(0);
      tab.abort();
      await res.body!.cancel();
      toolDone();
      await after.mock.calls[0][0];
      expect(settleToolCall).toHaveBeenCalledWith(expect.anything(), { output: "ok" });
      expect(finishTurn).toHaveBeenCalledWith(expect.objectContaining({ id: "m1", content: "Done.", status: "complete" }), []);
    });

    it("keeps the earlier text in every heartbeat, and ends on Stop", async () => {
      vi.mocked(runAgentLoop).mockImplementation(async ({ send, signal }) => {
        send({ type: "text-delta", messageId: "m1", delta: "Now" });
        await new Promise((resolve) => signal.addEventListener("abort", resolve));
        return { status: "interrupted", parts: [], text: "Before. Now", model: "fake", toolCalls: [] };
      });
      const text = approve();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(renewTurn).toHaveBeenLastCalledWith("m1", "Before. Now");
      vi.mocked(renewTurn).mockResolvedValueOnce("stop");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await text).toContain('"status":"interrupted"');
    });
  });
});
