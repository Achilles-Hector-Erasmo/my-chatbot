import { setTimeout as sleep } from "node:timers/promises";

// The Gemini model chain (GEMINI_MODELS): try a model, retry it once after a short pause, then move on to the next one.
// Pure on purpose (no SDK, no env), so the tests can drive it with fake models.

// 429 rate-limited · 500 internal error · 503 overloaded · 504 timed out: a busy model, worth trying again or elsewhere.
// Anything else (400 bad request, 401/403 bad key, 404 unknown model, Stop) would fail on every model the same way.
const RETRYABLE = new Set([429, 500, 503, 504]);

export function isRetryable(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status; // @google/genai's ApiError carries the HTTP status
  return typeof status === "number" && RETRYABLE.has(status);
}

type WalkArgs<T> = {
  models: string[]; // in order of preference
  startAt?: string; // the model this turn already uses: models before it were busy, so skip them
  open: (model: string, signal: AbortSignal) => Promise<T>; // resolves once the model answered (its first chunk)
  signal?: AbortSignal; // Stop: ends the walk at once
  firstChunkMs?: number; // a model that hasn't started answering by then is skipped (except the last one)
  pauseMs?: number; // before the one retry of the same model
  pause?: (ms: number, signal?: AbortSignal) => Promise<unknown>; // swapped out in tests
};

export async function walkModels<T>({
  models,
  startAt,
  open,
  signal,
  firstChunkMs = 10_000,
  pauseMs = 800,
  pause = defaultPause,
}: WalkArgs<T>) {
  const first = Math.max(0, startAt ? models.indexOf(startAt) : 0); // a model no longer in the list → start at the top
  let lastError: unknown = new Error("No Gemini models configured.");

  for (const model of models.slice(first)) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      // This attempt's own signal: Stop, or our timer. The timer is cleared once the model answers,
      // so a long answer is never cut off; only a slow START is.
      // The last model has no timer: there is nothing left to fall back to, so a slow answer beats an error.
      const timer = new AbortController();
      const isLast = model === models.at(-1);
      const timeout = isLast ? undefined : setTimeout(() => timer.abort(), firstChunkMs);
      try {
        const result = await open(model, signal ? AbortSignal.any([signal, timer.signal]) : timer.signal);
        return { model, result, fellBackFrom: model === models[first] ? undefined : models[first] };
      } catch (e) {
        if (signal?.aborted) throw e; // Stop
        if (timer.signal.aborted) {
          lastError = Object.assign(new Error(`${model} didn't start answering in ${firstChunkMs / 1000} s.`), { status: 504 });
          break; // too slow: retrying would be slow again, so go straight to the next model
        }
        if (!isRetryable(e)) throw e;
        lastError = e;
        if (attempt === 1) await pause(pauseMs + Math.random() * 400, signal); // jitter: retries don't all land at once
      } finally {
        clearTimeout(timeout);
      }
    }
  }
  throw lastError; // every model was busy: the caller tells the user to try again
}

const defaultPause = (ms: number, signal?: AbortSignal) => sleep(ms, undefined, { signal });
