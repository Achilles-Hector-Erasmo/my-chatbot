import { beforeEach, describe, expect, it, vi } from "vitest";
import { getConversation, showVersion } from "@/lib/db/queries";
import { getUser } from "@/lib/session";
import { POST } from "./route";

vi.mock("@/lib/session", () => ({ getUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({ getConversation: vi.fn(), listToolCalls: async () => [], showVersion: vi.fn() }));

const CHAT = "11111111-1111-4111-8111-111111111111";
const QUESTION = "22222222-2222-4222-8222-222222222222";
const post = (body: unknown = { messageId: QUESTION }, id = CHAT) =>
  POST(new Request("http://localhost/", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getUser).mockResolvedValue({ id: "u1" } as never);
  vi.mocked(getConversation).mockResolvedValue({ id: CHAT } as never);
});

describe("POST /api/conversations/[id]/version", () => {
  it("returns the messages of the version, with all its versions", async () => {
    const row = (id: string) => ({ id, parentId: null, role: "user", content: id, status: "complete" });
    vi.mocked(showVersion).mockResolvedValue({ rows: [row("q1"), row(QUESTION)], activeLeafId: QUESTION } as never);
    const res = await post();
    expect(showVersion).toHaveBeenCalledWith(CHAT, QUESTION);
    expect(await res.json()).toEqual({
      messages: [{ id: QUESTION, role: "user", content: QUESTION, status: "complete", tools: [], versions: ["q1", QUESTION] }],
    });
  });

  it.each([
    ["running", "A reply is still running. Wait or press Stop."],
    ["gone", "This chat has changed. Reload the page."],
  ] as const)("says why it can't switch: %s", async (reason, error) => {
    vi.mocked(showVersion).mockResolvedValue(reason);
    const res = await post();
    expect([res.status, await res.json()]).toEqual([409, { error }]);
  });

  it("changes nothing for someone else's chat, a bad id, or without a session", async () => {
    expect((await post({ messageId: "nope" })).status).toBe(400);
    expect((await post(undefined, "nope")).status).toBe(404);
    vi.mocked(getConversation).mockResolvedValue(null as never);
    expect((await post()).status).toBe(404);
    expect(getConversation).toHaveBeenCalledWith("u1", CHAT); // only the user's own chat
    vi.mocked(getUser).mockResolvedValue(null as never);
    expect((await post()).status).toBe(401);
    expect(showVersion).not.toHaveBeenCalled();
  });
});
