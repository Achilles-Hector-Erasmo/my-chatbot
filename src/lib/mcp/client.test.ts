import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpSession } from "./client";

// close() must not hold up a reply. The MCP client is a fake, and the URLs lead nowhere.
const sdk = vi.hoisted(() => ({ connect: vi.fn(), request: vi.fn(), close: vi.fn() }));
vi.mock("../env", () => ({
  env: {
    GOOGLE_CALENDAR_MCP_URL: "http://calendar.invalid",
    GOOGLE_GMAIL_MCP_URL: "http://gmail.invalid",
    OUR_MCP_URL: "http://ours.invalid",
    INTERNAL_MCP_SECRET: "test",
  },
}));
vi.mock("@modelcontextprotocol/sdk/client/index.js", () => ({
  Client: class {
    connect = sdk.connect;
    request = sdk.request;
    close = sdk.close;
  },
}));

beforeEach(() => {
  vi.useFakeTimers();
  sdk.connect.mockReset().mockResolvedValue(undefined);
  sdk.request.mockReset().mockResolvedValue({ tools: [] });
  sdk.close.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  expect(vi.getTimerCount()).toBe(0); // close() leaves no timer behind
  vi.useRealTimers();
});

describe("createMcpSession close", () => {
  it("closes open connections without waiting for the limit", async () => {
    const session = createMcpSession("token", "Test");
    await session.listTools("calendar");
    await session.listTools("gmail");
    await session.close(); // no timer was advanced
    expect(sdk.close).toHaveBeenCalledTimes(2);
  });

  it("waits 1 s at most for a connection still being made, and closes it when it is ready", async () => {
    let ready = () => {};
    sdk.connect.mockReturnValue(new Promise<void>((resolve) => (ready = resolve)));
    const session = createMcpSession("token", "Test");
    const call = session.listTools("calendar");
    const closed = vi.fn();
    const closing = session.close().then(closed);
    await vi.advanceTimersByTimeAsync(999);
    expect(closed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await closing;
    expect(sdk.close).not.toHaveBeenCalled();

    ready();
    await call;
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.close).toHaveBeenCalledOnce();
  });

  it("ignores a connection that fails after close() returned", async () => {
    // Vitest fails the run on an unhandled rejection, so reaching the end is the check.
    let fail: (reason: Error) => void = () => {};
    sdk.connect.mockReturnValue(new Promise<void>((_, reject) => (fail = reject)));
    const session = createMcpSession("token", "Test");
    const call = session.listTools("calendar").catch(() => "failed");
    const closing = session.close();
    await vi.advanceTimersByTimeAsync(1_000);
    await closing;
    fail(new Error("no answer"));
    expect(await call).toBe("failed");
    await vi.advanceTimersByTimeAsync(0);
    expect(sdk.close).not.toHaveBeenCalled();
  });

  it("doesn't throw or hang when closing itself fails or hangs", async () => {
    sdk.close.mockRejectedValueOnce(new Error("already gone")).mockReturnValueOnce(new Promise(() => {}));
    const session = createMcpSession("token", "Test");
    await session.listTools("calendar");
    await session.listTools("gmail");
    const closing = session.close();
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(closing).resolves.toBeUndefined();
  });
});
