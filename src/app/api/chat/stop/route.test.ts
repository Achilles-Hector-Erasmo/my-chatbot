import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestStop } from "@/lib/db/queries";
import { getUser } from "@/lib/session";
import { POST } from "./route";

vi.mock("@/lib/session", () => ({ getUser: vi.fn() }));
vi.mock("@/lib/db/queries", () => ({ requestStop: vi.fn() }));

const REPLY = "33333333-3333-4333-8333-333333333333";
const stop = async (body: unknown) =>
  (await POST(new Request("http://localhost/api/chat/stop", { method: "POST", body: JSON.stringify(body) }))).status;

beforeEach(() => {
  vi.mocked(getUser).mockResolvedValue({ id: "u1" } as never);
  vi.mocked(requestStop).mockReset().mockResolvedValue(true);
});

describe("POST /api/chat/stop", () => {
  it("stops the signed-in user's running reply", async () => {
    expect(await stop({ messageId: REPLY })).toBe(204);
    expect(requestStop).toHaveBeenCalledWith("u1", REPLY);
  });

  it("says not found for someone else's reply, or one that already ended", async () => {
    vi.mocked(requestStop).mockResolvedValue(false);
    expect(await stop({ messageId: REPLY })).toBe(404);
  });

  it("stops nothing when signed out or without a valid id", async () => {
    expect(await stop({ messageId: "x" })).toBe(400);
    vi.mocked(getUser).mockResolvedValue(null);
    expect(await stop({ messageId: REPLY })).toBe(401);
    expect(requestStop).not.toHaveBeenCalled();
  });
});
