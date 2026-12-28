import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMessage } from "@/lib/db/queries";
import { getUser } from "@/lib/session";
import { GET } from "./route";

vi.mock("@/lib/session", () => ({ getUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({ getMessage: vi.fn() }));

const REPLY = "33333333-3333-4333-8333-333333333333";
const get = (id: string) => GET(new Request(`http://localhost/api/messages/${id}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.mocked(getUser).mockResolvedValue({ id: "u1" } as never);
  vi.mocked(getMessage).mockReset().mockResolvedValue(null);
});

describe("GET /api/messages/[id]", () => {
  it("returns the user's reply as the chat shows it, without the raw parts", async () => {
    const row = { id: REPLY, role: "assistant", content: "Hel", parts: [{ text: "Hel" }], status: "streaming", heartbeatAt: new Date(), alive: true, stopRequested: false };
    vi.mocked(getMessage).mockResolvedValue({ row, calls: [] } as never);
    const res = await get(REPLY);
    expect(await res.json()).toEqual({ id: REPLY, role: "assistant", content: "Hel", status: "streaming", tools: [] });
    expect(getMessage).toHaveBeenCalledWith("u1", REPLY);
  });

  it("says not found for a missing message, someone else's, or a bad id", async () => {
    expect((await get(REPLY)).status).toBe(404);
    expect((await get("x")).status).toBe(404);
    expect(getMessage).toHaveBeenCalledOnce();
  });

  it("needs a signed-in user", async () => {
    vi.mocked(getUser).mockResolvedValue(null);
    expect((await get(REPLY)).status).toBe(401);
    expect(getMessage).not.toHaveBeenCalled();
  });
});
