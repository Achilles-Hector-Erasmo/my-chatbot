import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAgentLoop } from "@/lib/ai/agent-loop";
import { finishTurn, getConversation, interruptTurn, renewTurn, startChat, startTurn } from "@/lib/db/queries";
import { getGoogleToken } from "@/lib/google";
import { POST } from "./route";

// What this route hands to the agent loop. The loop, the database, Google and MCP are fakes: nothing leaves this machine.
const { after } = vi.hoisted(() => ({ after: vi.fn() }));
vi.mock("next/server", () => ({ after })); // the real one only works inside a Next.js request
vi.mock("@/lib/session", () => ({ getUser: async () => ({ id: "u1", name: "Test" }) }));
vi.mock("@/lib/google", () => ({ getGoogleToken: vi.fn(async () => "token") }));
const { close } = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock("@/lib/mcp/client", () => ({ createMcpSession: () => ({ close }) }));
vi.mock("@/lib/mcp/registry", () => ({ loadTools: async () => [] }));
vi.mock("@/lib/ai/agent-loop", () => ({ runAgentLoop: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({
  finishTurn: vi.fn(async () => true),
  getConversation: vi.fn(),
  interruptTurn: vi.fn(async () => {}),
  renewTurn: vi.fn(async () => "ok"),
  startChat: vi.fn(),
  startTurn: vi.fn(),
  touchConversation: vi.fn(),
}));

const CHAT = "11111111-1111-4111-8111-111111111111";
const PARENT = "33333333-3333-4333-8333-333333333333";
const QUESTION = { id: "q2", versions: ["q1", "q2"] };
const chat = (approvalMode: string) => ({ id: CHAT, title: "Test", approvalMode }) as never;

function post(signal?: AbortSignal, extra = {}) {
  const body = JSON.stringify({ conversationId: CHAT, text: "Hi", ...extra });
  return POST(new Request("http://localhost/api/chat", { method: "POST", body, signal }));
}
/** Sends one message to an existing chat and reads the whole reply stream. */
const send = async () => (await post()).text();

beforeEach(() => {
  vi.clearAllMocks();
  close.mockReset().mockResolvedValue(undefined);
  vi.mocked(getConversation).mockReset().mockResolvedValue(chat("allow_all"));
  vi.mocked(startTurn).mockResolvedValue({ history: [], question: QUESTION });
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

  it("sends the reply's id first, so it can be stopped from the start, with the question and its versions", async () => {
    const first = JSON.parse((await send()).split("\n")[0]);
    expect(first).toEqual({ type: "start", messageId: vi.mocked(startTurn).mock.calls[0][0].assistantId, question: QUESTION });
  });

  it("refuses a message while a reply is still running", async () => {
    vi.mocked(startTurn).mockResolvedValue("running");
    const res = await post();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "A reply is still running. Wait or press Stop." });
    expect(runAgentLoop).not.toHaveBeenCalled();
  });

  it("refuses a message that follows one that isn't in this chat any more", async () => {
    vi.mocked(startTurn).mockResolvedValue("gone");
    const res = await post(undefined, { parentId: PARENT });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "This chat has changed. Reload the page." });
    expect(runAgentLoop).not.toHaveBeenCalled();
  });

  it.each([
    ["the message it follows", { parentId: PARENT }, PARENT],
    ["null for a new first message", { parentId: null }, null],
    ["nothing from a page that doesn't say", {}, undefined],
  ])("passes on %s", async (_name, extra, parentId) => {
    await (await post(undefined, extra)).text();
    expect(startTurn).toHaveBeenCalledWith(expect.objectContaining({ conversationId: CHAT, parentId }));
  });

  it("saves an empty reply as interrupted, never as complete", async () => {
    vi.mocked(runAgentLoop).mockResolvedValue({ status: "complete", parts: [], text: "", model: "fake", toolCalls: [] });
    expect(await send()).toContain('"status":"cut_off"'); // nobody pressed Stop
    expect(finishTurn).toHaveBeenCalledWith(expect.objectContaining({ status: "interrupted" }), []);
  });

  it("ends the reply when the turn breaks, so Retry isn't refused", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    vi.mocked(runAgentLoop).mockRejectedValue(new Error("broken"));
    expect(await send()).toContain('"type":"error"');
    expect(interruptTurn).toHaveBeenCalledWith(vi.mocked(startTurn).mock.calls[0][0].assistantId);
  });
});

describe("POST /api/chat and a new chat", () => {
  const first = (extra = {}) => {
    const body = JSON.stringify({ text: "Hi", approvalMode: "smart", ...extra });
    return POST(new Request("http://localhost/api/chat", { method: "POST", body }));
  };
  beforeEach(() => void vi.mocked(startChat).mockReset().mockResolvedValue({ convo: chat("smart"), begun: { history: [], question: QUESTION } }));

  it("saves the chat and its first message in one step, and tells the browser the chat's id", async () => {
    const events = (await (await first()).text()).trim().split("\n").map((line) => JSON.parse(line));
    expect(startChat).toHaveBeenCalledWith({ userId: "u1", text: "Hi", assistantId: events[0].messageId, approvalMode: "smart" });
    expect(events[1]).toEqual({ type: "conversation", id: CHAT, title: "Test" });
    expect(startTurn).not.toHaveBeenCalled();
  });

  it("a first save that fails and is retried goes through that one step again", async () => {
    vi.mocked(startChat).mockRejectedValueOnce(new Error("database down"));
    await expect(first()).rejects.toThrow("database down"); // Next.js answers 500
    expect(runAgentLoop).not.toHaveBeenCalled();
    expect(await (await first({ retry: true })).text()).toContain('"status":"complete"');
    expect(startChat).toHaveBeenCalledTimes(2);
    expect(startTurn).not.toHaveBeenCalled();
  });

  it("saves nothing when the Google token can't be read", async () => {
    vi.mocked(getGoogleToken).mockRejectedValueOnce(new Error("database down"));
    await expect(first()).rejects.toThrow("database down");
    expect(startChat).not.toHaveBeenCalled();
  });

  it("someone else's chat is not found, and no new one is made", async () => {
    vi.mocked(getConversation).mockResolvedValue(null as never);
    expect((await first({ conversationId: CHAT, retry: true })).status).toBe(404);
    expect(startChat).not.toHaveBeenCalled();
    expect(startTurn).not.toHaveBeenCalled();
  });
});

describe("POST /api/chat without the browser", () => {
  /** A loop that writes "Hel", then waits until its signal ends it, as Gemini does. */
  const slowLoop = () =>
    vi.mocked(runAgentLoop).mockImplementation(async ({ send, signal }) => {
      send({ type: "text-delta", messageId: "m1", delta: "Hel" });
      if (!signal.aborted) await new Promise((resolve) => signal.addEventListener("abort", resolve));
      return { status: "interrupted", parts: [], text: "Hel", model: "fake", toolCalls: [] };
    });
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("finishes and saves the reply after the tab closes", async () => {
    let answer!: () => void;
    vi.mocked(runAgentLoop).mockImplementation(async ({ signal }) => {
      await new Promise<void>((resolve) => (answer = resolve));
      return { status: signal.aborted ? "interrupted" : "complete", parts: [], text: "Hello", model: "fake", toolCalls: [] };
    });
    const tab = new AbortController();
    const res = await post(tab.signal);
    await vi.advanceTimersByTimeAsync(0);
    tab.abort();
    await res.body!.cancel();
    answer();
    await after.mock.calls[0][0]; // what keeps the function alive on Vercel
    expect(finishTurn).toHaveBeenCalledWith(expect.objectContaining({ content: "Hello", status: "complete" }), []);
  });

  it("saves the text so far every second, and ends the reply on Stop", async () => {
    slowLoop();
    const text = send();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(renewTurn).toHaveBeenLastCalledWith(expect.any(String), "Hel");
    expect(finishTurn).not.toHaveBeenCalled();
    vi.mocked(renewTurn).mockResolvedValueOnce("stop");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await text).toContain('"status":"interrupted"');
    expect(finishTurn).toHaveBeenCalledOnce();
  });

  it("ends at the time limit as cut off, with the text saved", async () => {
    slowLoop();
    const text = send();
    await vi.advanceTimersByTimeAsync(285_000);
    expect(await text).toContain('"status":"cut_off"');
    expect(finishTurn).toHaveBeenCalledWith(expect.objectContaining({ content: "Hel", status: "interrupted" }), []);
    vi.mocked(renewTurn).mockClear();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(renewTurn).not.toHaveBeenCalled(); // the heartbeat ended with the turn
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
