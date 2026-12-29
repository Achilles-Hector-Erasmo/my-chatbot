import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hitTimeLimit, keepAlive, shownStatus, type Beat } from "./keep-alive";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const start = (beat: () => Promise<Beat>, startedAt = Date.now()) => keepAlive({ beat, startedAt });

describe("keepAlive", () => {
  it("beats once a second and leaves the turn alone", async () => {
    const beat = vi.fn(async (): Promise<Beat> => "ok");
    const turn = start(beat);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(beat).toHaveBeenCalledTimes(3);
    expect(turn.signal.aborted).toBe(false);
    turn.end();
  });

  it.each(["stop", "gone"] as const)("ends the turn on %s, which is not the time limit", async (answer) => {
    const turn = start(async () => answer);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(turn.signal.aborted).toBe(true);
    expect(hitTimeLimit(turn.signal)).toBe(false);
    turn.end();
  });

  it("ends the turn 285 s after the request came in", async () => {
    const turn = start(async () => "ok", Date.now() - 5_000); // 5 s already went by
    await vi.advanceTimersByTimeAsync(279_999);
    expect(turn.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(hitTimeLimit(turn.signal)).toBe(true);
    turn.end();
  });

  it("survives a failed beat, and still sees Stop after it", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const turn = start(vi.fn<() => Promise<Beat>>().mockRejectedValueOnce(new Error("database blip")).mockResolvedValue("stop"));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(turn.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(turn.signal.aborted).toBe(true);
    turn.end();
  });

  it("sends no second beat while one is still on its way", async () => {
    const beat = vi.fn(() => new Promise<Beat>(() => {}));
    const turn = start(beat);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(beat).toHaveBeenCalledOnce();
    turn.end();
  });

  it("does nothing more after end", async () => {
    const beat = vi.fn(async (): Promise<Beat> => "ok");
    const turn = start(beat);
    turn.end();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(beat).not.toHaveBeenCalled();
    expect(turn.signal.aborted).toBe(false);
  });
});

describe("shownStatus", () => {
  const byStop = AbortSignal.abort();
  const byLimit = AbortSignal.abort(new DOMException("limit", "TimeoutError"));
  const running = new AbortController().signal;

  it.each([
    ["interrupted", byStop, "interrupted"],
    ["interrupted", byLimit, "cut_off"],
    ["interrupted", running, "cut_off"], // an error, or an empty answer
    ["complete", byLimit, "complete"], // it finished just in time
    ["awaiting_approval", running, "awaiting_approval"],
  ])("%s, ended by %o: %s", (status, signal, shown) => {
    expect(shownStatus(status, signal)).toBe(shown);
  });
});
