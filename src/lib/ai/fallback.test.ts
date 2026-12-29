import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isDailyLimit, isRetryable, walkModels } from "./fallback";

const MODELS = ["gemini-3.6-flash", "gemini-3.8-flash", "gemini-4-hydrogen"];
const busy = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status }); // shaped like ApiError
const noPause = async () => {};

/**
 * A fake open(): each call takes the next outcome and logs which model it tried.
 * An Error is thrown, "ok" answers, "hang" never answers (like a model stuck in a queue) until its signal aborts.
 */
function script(...outcomes: (Error | "ok" | "hang")[]) {
  const tried: string[] = [];
  const open = async (model: string, signal: AbortSignal) => {
    tried.push(model);
    const next = outcomes.shift();
    if (next instanceof Error) throw next;
    if (next === "hang") {
      return new Promise<string>((_, reject) => {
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

const dailyLimit = Object.assign(new Error('{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}'), { status: 429 });

describe("isDailyLimit", () => {
  it("is only a 429 that names a daily quota", () => {
    expect(isDailyLimit(dailyLimit)).toBe(true);
    expect(isDailyLimit(busy(429))).toBe(false); // too many in a minute: soon over
    expect(isDailyLimit(Object.assign(new Error("PerDay"), { status: 503 }))).toBe(false);
    expect(isDailyLimit(null)).toBe(false);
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

  it("asks the model that answered the last step first", async () => {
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

describe("walkModels with slow models", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  type Plan = { after?: number; error?: Error }; // answers (or fails) after this many ms; no `after` = never

  /** A fake open() with a timed plan per model. Logs when each model started and when it was cancelled. */
  function timed(...plans: Plan[]) {
    const begin = Date.now();
    const started: [string, number][] = [];
    const cancelled: string[] = [];
    const signals = new Map<string, AbortSignal>();
    const open = (model: string, signal: AbortSignal) => {
      started.push([model, Date.now() - begin]);
      signals.set(model, signal);
      const { after, error } = plans[MODELS.indexOf(model)];
      return new Promise<string>((resolve, reject) => {
        if (after !== undefined) setTimeout(() => (error ? reject(error) : resolve(`stream from ${model}`)), after);
        signal.addEventListener("abort", () => {
          cancelled.push(model);
          reject(new Error("aborted"));
        });
      });
    };
    return { open, started, cancelled, signals };
  }
  /** Runs the walk to its end and says how long it took. */
  async function run(open: ReturnType<typeof timed>["open"], signal?: AbortSignal) {
    const begin = Date.now();
    const walk = walkModels({ models: MODELS, open, signal, pause: noPause }).then(
      (r) => ({ ...r, error: undefined, ms: Date.now() - begin }),
      (error) => ({ model: undefined, fellBackFrom: undefined, result: undefined, error, ms: Date.now() - begin }),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    return walk;
  }
  const [A, B, C] = MODELS;

  it("the first model answers after 20 s and the others never do → the reply comes from the first", async () => {
    const { open, started, cancelled } = timed({ after: 20_500 }, {}, {});
    expect(await run(open)).toMatchObject({ model: A, result: `stream from ${A}`, fellBackFrom: undefined, ms: 20_500 });
    expect(started).toEqual([[A, 0], [B, 10_000], [C, 20_000]]);
    expect(cancelled).toEqual([B, C]);
  });

  it("the next model answers first → it is used and the slow one is cancelled", async () => {
    const { open, started, cancelled } = timed({ after: 20_000 }, { after: 2_000 }, {});
    expect(await run(open)).toMatchObject({ model: B, fellBackFrom: A, ms: 12_000 });
    expect(started).toEqual([[A, 0], [B, 10_000]]); // the third never starts
    expect(cancelled).toEqual([A]);
  });

  it("a model that answers within 10 s runs alone", async () => {
    const { open, started, cancelled } = timed({ after: 9_900 }, {}, {});
    expect(await run(open)).toMatchObject({ model: A, ms: 9_900 });
    expect(started).toEqual([[A, 0]]);
    expect(cancelled).toEqual([]);
  });

  it("Stop still reaches the winner after it started answering", async () => {
    const stop = new AbortController();
    const { open, signals } = timed({}, { after: 1_000 }, {});
    await run(open, stop.signal);
    expect(signals.get(B)?.aborted).toBe(false);
    stop.abort();
    expect(signals.get(B)?.aborted).toBe(true);
  });

  it("the newest model is busy twice → the next one starts at once, beside the slow one", async () => {
    const { open, started } = timed({ after: 30_000 }, { after: 500, error: busy(503) }, {});
    expect(await run(open)).toMatchObject({ model: A, ms: 30_000 });
    expect(started).toEqual([[A, 0], [B, 10_000], [B, 10_500], [C, 11_000]]);
  });

  it("an older model that fails late starts nothing extra", async () => {
    const { open, started } = timed({ after: 12_000, error: busy(400) }, { after: 5_000 }, {});
    expect(await run(open)).toMatchObject({ model: B, ms: 15_000 });
    expect(started).toEqual([[A, 0], [B, 10_000]]);
  });

  it("a non-retryable error starts no more models, but a slow one may still answer", async () => {
    const { open, started } = timed({ after: 25_000 }, { after: 100, error: busy(404) }, {});
    expect(await run(open)).toMatchObject({ model: A, ms: 25_000 });
    expect(started).toEqual([[A, 0], [B, 10_000]]);
  });

  it("the slow one fails too → the non-retryable error is the one reported", async () => {
    const { open } = timed({ after: 25_000, error: busy(503) }, { after: 100, error: busy(404) }, {});
    expect((await run(open)).error).toMatchObject({ status: 404 });
  });

  it("Stop cancels every running model at once and starts no more", async () => {
    const stop = new AbortController();
    const { open, started, cancelled } = timed({}, {}, {});
    setTimeout(() => stop.abort(), 12_000);
    const r = await run(open, stop.signal);
    expect(r.error).toMatchObject({ name: "AbortError" });
    expect(r.ms).toBe(12_000);
    expect(started).toEqual([[A, 0], [B, 10_000]]);
    expect(cancelled.toSorted()).toEqual([A, B].toSorted());
  });

  it("already stopped → no model is asked", async () => {
    const { open, started } = timed({ after: 0 }, {}, {});
    expect((await run(open, AbortSignal.abort())).error).toMatchObject({ name: "AbortError" });
    expect(started).toEqual([]);
  });
});

describe("walkModels asks again", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const [A, B, C] = MODELS;

  /** answer(model, seconds) decides each request when it is made: an Error fails, true answers, a number answers after so many seconds, false never. */
  async function walk(answer: (model: string, at: number) => Error | boolean | number, options: { startAt?: string; limit?: number; lateDailyLimit?: number } = {}) {
    const begin = Date.now();
    const seconds = () => Math.round((Date.now() - begin) / 1000);
    const asked: [string, number][] = [];
    const waiting: number[] = [];
    const stop = new AbortController();
    if (options.limit) setTimeout(() => stop.abort(new DOMException("limit", "TimeoutError")), options.limit * 1000);
    const open = (model: string, signal: AbortSignal) => {
      asked.push([model, seconds()]);
      const now = answer(model, seconds());
      if (now instanceof Error) return Promise.reject(now);
      return new Promise<string>((resolve, reject) => {
        if (now === false && options.lateDailyLimit) setTimeout(() => reject(dailyLimit), options.lateDailyLimit * 1000);
        if (now !== false) setTimeout(() => resolve(model), now === true ? 0 : now * 1000);
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    };
    const done = walkModels({ models: MODELS, startAt: options.startAt, open, signal: stop.signal, pause: noPause, onWaiting: () => waiting.push(seconds()) }).then(
      (r) => ({ model: r.model, fellBackFrom: r.fellBackFrom, error: undefined, at: seconds() }),
      (error) => ({ model: undefined, fellBackFrom: undefined, error, at: seconds() }),
    );
    await vi.advanceTimersByTimeAsync(400_000);
    return { ...(await done), asked, waiting };
  }

  it("every model is busy, then one recovers → the reply comes, and the user was told once", async () => {
    const r = await walk((_, at) => (at < 30 ? busy(503) : true));
    expect(r).toMatchObject({ model: B, fellBackFrom: A, at: 50, waiting: [0] }); // told as soon as all three said so
    expect(r.asked.slice(0, 6).map(([m]) => m)).toEqual([A, A, B, B, C, C]); // two tries each
    expect(r.asked.slice(6)).toEqual([[A, 20], [B, 50]]);
  });

  it("every model stays busy → 10 requests with longer and longer waits, then the error", async () => {
    const r = await walk(() => busy(503));
    expect(r.error).toMatchObject({ status: 503 });
    expect(r.asked).toHaveLength(10);
    expect(r.asked.slice(6)).toEqual([[A, 20], [B, 50], [C, 90], [A, 140]]);
    expect(r.at).toBe(140);
  });

  it("nobody answers at all → asked again until the time limit", async () => {
    const r = await walk(() => false, { limit: 285 });
    expect(r.error).toMatchObject({ name: "TimeoutError" });
    expect(r.asked).toEqual([[A, 0], [B, 10], [C, 20], [A, 40], [B, 70], [C, 110], [A, 160], [B, 220]]);
    expect(r).toMatchObject({ at: 285, waiting: [40] });
  });

  it("an old request may still answer after newer ones were sent", async () => {
    const r = await walk((model, at) => (model === A && at === 0 ? 100 : false));
    expect(r).toMatchObject({ model: A, fellBackFrom: undefined, at: 100 });
  });

  it("after the 10th request, one that is still silent may answer", async () => {
    const r = await walk((model, at) => (model === A && at === 0 ? 250 : busy(503)));
    expect(r.asked).toHaveLength(10);
    expect(r).toMatchObject({ model: A, at: 250 });
  });

  it("a model whose daily quota is used up is not asked again", async () => {
    const r = await walk((model, at) => (model === A ? dailyLimit : at < 30 ? busy(503) : true));
    expect(r.asked.filter(([m]) => m === A)).toHaveLength(1);
    expect(r.model).toBe(C);
  });

  it("a model that reports its daily limit twice takes no other model out of the round", async () => {
    let first = true; // A's first request stays open and fails late, after its second one
    const r = await walk((model, at) => {
      if (model === A && first) return (first = false);
      if (model === A) return dailyLimit;
      return at < 100 ? busy(503) : true;
    }, { lateDailyLimit: 45 });
    expect(r.asked.filter(([, at]) => at > 45).map(([m]) => m)).toEqual([B, C]); // both are still asked
    expect(r.model).toBe(C);
  });

  it("every daily quota is used up → the error at once", async () => {
    const r = await walk(() => dailyLimit);
    expect(r).toMatchObject({ error: dailyLimit, at: 0, waiting: [] });
    expect(r.asked).toHaveLength(3);
  });

  it("the last model answered the step before, and now hangs → the others are its backup (C11)", async () => {
    const back = await walk((model) => model !== C, { startAt: C });
    expect(back).toMatchObject({ model: A, fellBackFrom: undefined, asked: [[C, 0], [A, 10]] }); // back to the preferred one
    const other = await walk((model) => model === B, { startAt: C });
    expect(other).toMatchObject({ model: B, fellBackFrom: C, asked: [[C, 0], [A, 10], [B, 20]] });
  });
});
