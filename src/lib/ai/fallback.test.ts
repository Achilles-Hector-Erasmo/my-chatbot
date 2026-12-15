import { describe, expect, it } from "vitest";
import { isRetryable, walkModels } from "./fallback";

const MODELS = ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-4-hydrogen"];
const busy = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status }); // shaped like ApiError
const noPause = async () => {};

/**
 * A fake open(): each call takes the next outcome and logs which model it tried.
 * An Error is thrown, "ok" answers, "slow" answers after 60 ms (unless aborted first),
 * "hang" never answers (like a model stuck in a queue) until its signal aborts.
 */
function script(...outcomes: (Error | "ok" | "slow" | "hang")[]) {
  const tried: string[] = [];
  const open = async (model: string, signal: AbortSignal) => {
    tried.push(model);
    const next = outcomes.shift();
    if (next instanceof Error) throw next;
    if (next === "hang" || next === "slow") {
      return new Promise<string>((resolve, reject) => {
        if (next === "slow") setTimeout(() => resolve(`slow stream from ${model}`), 60);
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    }
    return `stream from ${model}`;
  };
  return { open, tried };
}

describe("isRetryable", () => {
  it("429, 500, 503 and 504 are worth another try", () => {
    for (const s of [429, 500, 503, 504]) expect(isRetryable(busy(s))).toBe(true);
  });

  it("bad requests, bad keys, unknown models and plain errors are not", () => {
    for (const s of [400, 401, 403, 404]) expect(isRetryable(busy(s))).toBe(false);
    expect(isRetryable(new Error("network down"))).toBe(false);
    expect(isRetryable(null)).toBe(false);
  });
});

describe("walkModels", () => {
  it("uses the first model when it answers", async () => {
    const { open, tried } = script("ok");
    const r = await walkModels({ models: MODELS, open, pause: noPause });
    expect(r).toEqual({ model: "gemini-3.6-flash", result: "stream from gemini-3.6-flash", fellBackFrom: undefined });
    expect(tried).toEqual(["gemini-3.6-flash"]);
  });

  it("a 504 gets one retry on the same model", async () => {
    const { open, tried } = script(busy(504), "ok");
    const r = await walkModels({ models: MODELS, open, pause: noPause });
    expect(r.model).toBe("gemini-3.6-flash");
    expect(r.fellBackFrom).toBeUndefined();
    expect(tried).toEqual(["gemini-3.6-flash", "gemini-3.6-flash"]);
  });

  it("busy twice → the next model, and says which one it fell back from", async () => {
    const { open, tried } = script(busy(503), busy(500), "ok");
    const r = await walkModels({ models: MODELS, open, pause: noPause });
    expect(r).toMatchObject({ model: "gemini-3.8-flash", fellBackFrom: "gemini-3.6-flash" });
    expect(tried).toEqual(["gemini-3.6-flash", "gemini-3.6-flash", "gemini-3.8-flash"]);
  });

  it("a non-retryable error stops at once: no retry, no other model", async () => {
    const { open, tried } = script(busy(400), "ok");
    await expect(walkModels({ models: MODELS, open, pause: noPause })).rejects.toMatchObject({ status: 400 });
    expect(tried).toEqual(["gemini-3.6-flash"]);
  });

  it("every model busy → throws the last error, after 2 tries each", async () => {
    const { open, tried } = script(busy(429), busy(429), busy(503), busy(503), busy(504), busy(504));
    await expect(walkModels({ models: MODELS, open, pause: noPause })).rejects.toMatchObject({ status: 504 });
    expect(tried).toHaveLength(6);
  });

  it("starts at the model the turn already uses (busy ones before it are skipped)", async () => {
    const { open, tried } = script("ok");
    const r = await walkModels({ models: MODELS, startAt: "gemini-4-hydrogen", open, pause: noPause });
    expect(r).toMatchObject({ model: "gemini-4-hydrogen", fellBackFrom: undefined });
    expect(tried).toEqual(["gemini-4-hydrogen"]);
  });

  it("a model that is no longer in the list → starts from the top", async () => {
    const { open, tried } = script("ok");
    await walkModels({ models: MODELS, startAt: "old-model", open, pause: noPause });
    expect(tried).toEqual(["gemini-3.6-flash"]);
  });

  it("a model that doesn't start answering in time is skipped, without a retry", async () => {
    const { open, tried } = script("hang", "ok");
    const r = await walkModels({ models: MODELS, open, pause: noPause, firstChunkMs: 30 });
    expect(r).toMatchObject({ model: "gemini-3.8-flash", fellBackFrom: "gemini-3.6-flash" });
    expect(tried).toEqual(["gemini-3.6-flash", "gemini-3.8-flash"]);
  });

  it("a slow start is cut off: 60 ms against a 20 ms limit → the next model", async () => {
    const { open, tried } = script("slow", "ok");
    const r = await walkModels({ models: MODELS, open, pause: noPause, firstChunkMs: 20 });
    expect(r.model).toBe("gemini-3.8-flash");
    expect(tried).toEqual(["gemini-3.6-flash", "gemini-3.8-flash"]);
  });

  it("the last model has no limit: nothing is left to fall back to, so a slow answer beats an error", async () => {
    const { open, tried } = script("hang", "hang", "slow");
    const r = await walkModels({ models: MODELS, open, pause: noPause, firstChunkMs: 20 });
    expect(r).toMatchObject({ model: "gemini-4-hydrogen", result: "slow stream from gemini-4-hydrogen", fellBackFrom: "gemini-3.6-flash" });
    expect(tried).toEqual(MODELS);
  });

  it("Stop while a model hangs ends the walk (it isn't mistaken for a timeout)", async () => {
    const controller = new AbortController();
    const { open, tried } = script("hang", "ok");
    setTimeout(() => controller.abort(), 20);
    await expect(walkModels({ models: MODELS, open, signal: controller.signal, firstChunkMs: 1000 })).rejects.toThrow("aborted");
    expect(tried).toEqual(["gemini-3.6-flash"]);
  });

  it("Stop during the pause ends the walk", async () => {
    const controller = new AbortController();
    const { open, tried } = script(busy(503), "ok");
    setTimeout(() => controller.abort(), 20);
    // real pause (default), 1 s long: the abort after 20 ms must cut it short
    await expect(walkModels({ models: MODELS, open, signal: controller.signal, pauseMs: 1000 })).rejects.toThrow();
    expect(tried).toEqual(["gemini-3.6-flash"]);
  });
});
