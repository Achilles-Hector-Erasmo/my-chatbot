import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { McpSession } from "./client";
import { findDuplicate, toDuplicate } from "./duplicate";

describe("toDuplicate", () => {
  it("reads the count and the date", () => {
    expect(toDuplicate({ count: 2, due: "2026-12-30" })).toEqual({ kind: "duplicate", count: 2, due: "2026-12-30" });
    expect(toDuplicate({ count: 1 })).toEqual({ kind: "duplicate", count: 1 });
    expect(toDuplicate({ count: 1, due: 42 })).toEqual({ kind: "duplicate", count: 1 });
  });

  it("gives null without a match, or for an output it can't read", () => {
    for (const output of [{ count: 0 }, null, undefined, "text", 42, [], {}, { text: "Not JSON" }, { count: "2" }, { count: -1 }, { count: 1.5 }, { count: NaN }]) {
      expect(toDuplicate(output)).toBeNull();
    }
  });
});

// The time limit and Stop are shared with findTarget: target.test.ts has the details.
describe("findDuplicate", () => {
  const session = (callTool: unknown) => ({ callTool }) as McpSession;
  const open = () => new AbortController().signal;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("asks our own server, with the full title", async () => {
    const title = "x".repeat(300);
    const callTool = vi.fn().mockResolvedValue({ content: [], structuredContent: { count: 1, due: "2026-12-30" } });
    expect(await findDuplicate(session(callTool), { title, notes: "Private" }, open())).toEqual({ kind: "duplicate", count: 1, due: "2026-12-30" });
    expect(callTool).toHaveBeenCalledExactlyOnceWith("productivity", "tasks_same_name", { title }, expect.any(AbortSignal));
  });

  it("asks nothing without a usable title", async () => {
    const callTool = vi.fn();
    for (const title of [undefined, null, 42, "", " ", "\u200B"]) expect(await findDuplicate(session(callTool), { title }, open())).toBeNull();
    expect(callTool).not.toHaveBeenCalled();
  });

  it("gives null when the check fails", async () => {
    const refused = vi.fn().mockResolvedValue({ isError: true, content: [{ type: "text", text: "Google Tasks returned HTTP 500." }] });
    expect(await findDuplicate(session(refused), { title: "A" }, open())).toBeNull();
    expect(await findDuplicate(session(vi.fn().mockRejectedValue(new Error("network"))), { title: "A" }, open())).toBeNull();
    expect(await findDuplicate(null, { title: "A" }, open())).toBeNull(); // Google not connected
  });

  it("gives null after 5 s without an answer", async () => {
    const done = vi.fn();
    const check = findDuplicate(session(() => new Promise<never>(() => {})), { title: "A" }, open()).then(done);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await check;
    expect(done).toHaveBeenCalledWith(null);
  });
});
