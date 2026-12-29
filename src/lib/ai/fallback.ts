import { setTimeout as sleep } from "node:timers/promises";

// The Gemini model chain (GEMINI_MODELS). A busy model is retried once after a short pause, then the next one takes over.
// A slow model keeps its chance: the next one starts beside it, the first to answer is used, and the others are cancelled.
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
  firstChunkMs?: number; // a model that hasn't started answering by then gets the next one beside it
  pauseMs?: number; // before the one retry of the same model
  pause?: (ms: number, signal?: AbortSignal) => Promise<unknown>; // swapped out in tests
};

export function walkModels<T>({
  models,
  startAt,
  open,
  signal,
  firstChunkMs = 10_000,
  pauseMs = 800,
  pause = defaultPause,
}: WalkArgs<T>) {
  const chain = models.slice(Math.max(0, startAt ? models.indexOf(startAt) : 0)); // a model no longer in the list → start at the top

  /** One model: a busy one gets a second try. */
  async function tryModel(model: string, own: AbortSignal) {
    try {
      return await open(model, own);
    } catch (e) {
      if (own.aborted || !isRetryable(e)) throw e;
      await pause(pauseMs + Math.random() * 400, own); // jitter: retries don't all land at once
      own.throwIfAborted();
      return open(model, own);
    }
  }

  return new Promise<{ model: string; result: T; fellBackFrom?: string }>((resolve, reject) => {
    const running = new Set<AbortController>(); // one per model that may still answer
    let next = 0; // the model to start next
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    let refused = false; // a non-retryable error: no other model would do better
    let lastError: unknown = new Error("No Gemini models configured.");

    /** Ends the walk: cancels every model except the winner, whose signal must keep working for the rest of its answer. */
    function finish(winner?: AbortController) {
      over = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onStop);
      for (const c of running) if (c !== winner) c.abort();
    }
    function onStop() {
      finish();
      reject(signal?.reason);
    }

    function startNext() {
      clearTimeout(timer);
      const position = next++;
      const model = chain[position];
      const own = new AbortController();
      running.add(own);
      if (next < chain.length) timer = setTimeout(startNext, firstChunkMs);

      tryModel(model, signal ? AbortSignal.any([signal, own.signal]) : own.signal).then(
        (result) => {
          if (over) return; // another model was first
          finish(own);
          resolve({ model, result, fellBackFrom: position === 0 ? undefined : chain[0] });
        },
        (e) => {
          if (over) return; // cancelled by finish()
          running.delete(own);
          if (!refused) lastError = e;
          if (!isRetryable(e)) {
            refused = true;
            next = chain.length; // start no more, but a model that is already running may still answer
            clearTimeout(timer);
          }
          if (position === next - 1 && next < chain.length) startNext(); // the newest one failed: don't wait for the timer
          else if (running.size === 0) {
            finish();
            reject(lastError); // every model failed: the caller tells the user to try again
          }
        },
      );
    }

    if (signal?.aborted) return onStop();
    signal?.addEventListener("abort", onStop);
    if (chain.length === 0) {
      finish();
      reject(lastError);
    } else startNext();
  });
}

const defaultPause = (ms: number, signal?: AbortSignal) => sleep(ms, undefined, { signal });
