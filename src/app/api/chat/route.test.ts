import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgentLoop } from "@/lib/ai/agent-loop";
import { finishTurn, getConversation, interruptTurn, startTurn } from "@/lib/db/queries";
import { POST } from "./route";

// What this route hands to the agent loop. The loop, the database, Google and MCP are fakes: nothing leaves this machine.
vi.mock("@/lib/session", () => ({ getUser: async () => ({ id: "u1", name: "Test" }) }));
vi.mock("@/lib/google", () => ({ getGoogleToken: async () => "token" }));
const { close } = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock("@/lib/mcp/client", () => ({ createMcpSession: () => ({ close }) }));
vi.mock("@/lib/mcp/registry", () => ({ loadTools: async () => [] }));
vi.mock("@/lib/ai/agent-loop", () => ({ runAgentLoop: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  createConversation: vi.fn(),
  finishTurn: vi.fn(async () => true),
  getConversation: vi.fn(),
  interruptTurn: vi.fn(async () => {}),
  startTurn: vi.fn(),
  touchConversation: vi.fn(),
}));

const CHAT = "11111111-1111-4111-8111-111111111111";
const chat = (approvalMode: string) => ({ id: CHAT, title: "Test", approvalMode }) as never;

function post() {
  const body = JSON.stringify({ conversationId: CHAT, text: "Hi" });
  return POST(new Request("http://localhost/api/chat", { method: "POST", body }));
}
/** Sends one message to an existing chat and reads the whole reply stream. */
const send = async () => (await post()).text();

beforeEach(() => {
  vi.clearAllMocks();
  close.mockReset().mockResolvedValue(undefined);
  vi.mocked(getConversation).mockReset().mockResolvedValue(chat("allow_all"));
  vi.mocked(startTurn).mockResolvedValue([]);
  vi.mocked(runAgentLoop).mockResolvedValue({ status: "complete", parts: [], text: "Hello", model: "fake", toolCalls: [] });
});

describe("POST /api/chat and the approval mode", () => {
  it("reads the mode again each time the loop asks, and says ask once the chat is gone", async () => {
    await send();
    const { getMode } = vi.mocked(runAgentLoop).mock.calls[0][0];
    expect(await getMode()).toBe("allow_all");
    vi.mocked(getConversation).mockResolvedValue(chat("smart"));
    expect(await getMode()).toBe("smart");
    vi.mocked(getConversation).mockResolvedValue(null as never);
    expect(await getMode()).toBe("ask");
    expect(getConversation).toHaveBeenLastCalledWith("u1", CHAT); // only the user's own chat
  });
});

describe("POST /api/chat and the saved reply", () => {
  it("starts the reply before the loop runs, and finishes the same one", async () => {
    await send();
    const { assistantId } = vi.mocked(startTurn).mock.calls[0][0];
    expect(vi.mocked(startTurn).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runAgentLoop).mock.invocationCallOrder[0]);
    expect(finishTurn).toHaveBeenCalledWith(expect.objectContaining({ id: assistantId, content: "Hello", status: "complete" }), []);
  });

  it("refuses a message while a reply is still running", async () => {
    vi.mocked(startTurn).mockResolvedValue(null);
    const res = await post();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "A reply is still running. Wait or press Stop." });
    expect(runAgentLoop).not.toHaveBeenCalled();
  });

  it("saves an empty reply as interrupted, never as complete", async () => {
    vi.mocked(runAgentLoop).mockResolvedValue({ status: "complete", parts: [], text: "", model: "fake", toolCalls: [] });
    expect(await send()).toContain('"status":"interrupted"');
    expect(finishTurn).toHaveBeenCalledWith(expect.objectContaining({ status: "interrupted" }), []);
  });

  it("ends the reply when the turn breaks, so Retry isn't refused", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(runAgentLoop).mockRejectedValue(new Error("broken"));
    expect(await send()).toContain('"type":"error"');
    expect(interruptTurn).toHaveBeenCalledWith(vi.mocked(startTurn).mock.calls[0][0].assistantId);
  });
});

describe("POST /api/chat and closing the MCP session", () => {
  it("saves the turn and sends done, even when closing never finishes", async () => {
    close.mockReturnValue(new Promise(() => {}));
    const reader = (await post()).body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = "";
    while (!text.includes('"type":"done"')) text += (await reader.read()).value; // the stream itself stays open
    expect(finishTurn).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it("closes the session when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(finishTurn).mockRejectedValueOnce(new Error("database down"));
    expect(await send()).toContain('"type":"error"');
    expect(close).toHaveBeenCalledOnce();
  });
});
