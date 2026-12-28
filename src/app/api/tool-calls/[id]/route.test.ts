import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgentLoop } from "@/lib/ai/agent-loop";
import { claimToolCall, getConversation, settleToolCall } from "@/lib/db/queries";
import { POST } from "./route";

// What this route hands to the agent loop. The loop, the database, Google and MCP are fakes: nothing leaves this machine.
vi.mock("next/server", () => ({ after: () => {} })); // the real one only works inside a Next.js request
vi.mock("@/lib/session", () => ({ getUser: async () => ({ id: "u1", name: "Test" }) }));
vi.mock("@/lib/google", () => ({ getGoogleToken: async () => "token" }));
vi.mock("@/lib/mcp/client", () => ({ createMcpSession: () => ({ close: async () => {} }) }));
vi.mock("@/lib/mcp/registry", () => ({ loadTools: async () => [] }));
vi.mock("@/lib/ai/agent-loop", () => ({ runAgentLoop: vi.fn(), executeTool: vi.fn(async () => ({ output: {} })) }));
vi.mock("@/lib/db/queries", () => ({
  claimToolCall: vi.fn(),
  getConversation: vi.fn(),
  listMessages: vi.fn(async () => [{ id: "m1", role: "assistant", content: "", parts: [], status: "awaiting_approval" }]),
  finishTurn: vi.fn(async () => true),
  settleToolCall: vi.fn(),
  touchConversation: vi.fn(),
}));

const CALL = "22222222-2222-4222-8222-222222222222";
const chat = (approvalMode: string) => ({ id: "chat1", title: "Test", approvalMode }) as never;

/** Approves the waiting call and reads the whole reply stream. */
async function approve() {
  const request = new Request(`http://localhost/api/tool-calls/${CALL}`, { method: "POST", body: JSON.stringify({ decision: "approve" }) });
  const res = await POST(request, { params: Promise.resolve({ id: CALL }) });
  return res.text();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getConversation).mockReset().mockResolvedValue(chat("allow_all"));
  vi.mocked(claimToolCall).mockResolvedValue({ id: CALL, conversationId: "chat1" } as never);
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
