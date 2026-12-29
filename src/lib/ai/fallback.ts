import { setTimeout as sleep } from "node:timers/promises";

// The Gemini model chain (GEMINI_MODELS). A busy model is retried once after a short pause, then the next one takes over.
// A slow model keeps its chance: the next one starts beside it, the first to answer is used, and the others are cancelled.
// Once every model was asked, they are asked again, with longer and longer waits: an overload can end within minutes (C12).
// Pure on purpose (no SDK, no env), so the tests can drive it with fake models.

// 429 rate-limited · 500 internal error · 503 overloaded · 504 timed out: a busy model, worth trying again or elsewhere.
// Anything else (400 bad request, 401/403 bad key, 404 unknown model, Stop) would fail on every model the same way.
const RETRYABLE = new Set([429, 500, 503, 504]);

export function isRetryable(e: unknown): boolean {
  const status = (e as { status?: unknown } | null)?.status; // @google/genai's ApiError carries the HTTP status
  return typeof status === "number" && RETRYABLE.has(status);
}

/** The free quota of this model is used up until tomorrow, so asking it again today is pointless. */
export function isDailyLimit(e: unknown): boolean {
  const { status, message } = (e ?? {}) as { status?: unknown; message?: unknown };
  return status === 429 && /PerDay/i.test(String(message)); // Google names the quota, e.g. GenerateRequestsPerDayPerProjectPerModel
}

type WalkArgs<T> = {
  models: string[]; // in order of preference
  startAt?: string; // the model that answered this turn's last step: ask it first, the others are its backup
  open: (model: string, signal: AbortSignal) => Promise<T>; // resolves once the model answered (its first chunk)
  signal?: AbortSignal; // Stop: ends the walk at once
  firstChunkMs?: number; // a model that hasn't started answering by then gets the next one beside it
  maxRequests?: number; // in total: each one counts toward the free daily quota
  onWaiting?: () => void; // called once: every model said it's busy, or stayed silent until it was asked again
  pauseMs?: number; // before the one retry of the same model
  pause?: (ms: number, signal?: AbortSignal) => Promise<unknown>; // swapped out in tests
};

export function walkModels<T>({
  models,
  startAt,
  open,
  signal,
  firstChunkMs = 10_000,
  maxRequests = 10,
  onWaiting,
  pauseMs = 800,
  pause = defaultPause,
}: WalkArgs<T>) {
  return new Promise<{ model: string; result: T; fellBackFrom?: string }>((resolve, reject) => {
    // Who is asked next. An asked model goes to the back, so the ones not asked yet are always in front.
    let queue = [...new Set(startAt && models.includes(startAt) ? [startAt, ...models] : models)];
    const usual = queue[0];
    const asked = new Set<string>();
    const running = new Set<AbortController>(); // one per request that may still answer
    let newest: AbortController | undefined;
    let requests = 0;
    let rounds = 0; // how often we waited since every model was asked: each wait is longer
    let timer: ReturnType<typeof setTimeout> | undefined; // starts the next request
    let told = false; // onWaiting was called
    let over = false;
    let refused = false; // a non-retryable error: no other model would do better
    let lastError: unknown = new Error("No Gemini models configured.");

    /** Ends the walk: cancels every request except the winner, whose signal must keep working for the rest of its answer. */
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

    function tellWaiting() {
      if (!told) onWaiting?.();
      told = true;
    }

    const nextIsNew = () => !asked.has(queue[0]);
    const mayAskMore = () => !refused && queue.length > 0 && requests < maxRequests;

    function ask(model: string, own: AbortSignal) {
      requests++;
      return open(model, own);
    }

    /** The first time a model is asked, a busy one gets a second try. */
    async function tryModel(model: string, own: AbortSignal, firstTime: boolean) {
      try {
        return await ask(model, own);
      } catch (e) {
        if (own.aborted || !firstTime || !isRetryable(e) || isDailyLimit(e) || !mayAskMore()) throw e;
        await pause(pauseMs + Math.random() * 400, own); // jitter: retries don't all land at once
        own.throwIfAborted();
        return ask(model, own);
      }
    }

    function startNext() {
      clearTimeout(timer);
      timer = undefined;
      if (!mayAskMore()) return failIfNothingLeft();

      const model = queue.shift()!;
      const firstTime = !asked.has(model);
      asked.add(model);
      queue.push(model);
      if (!firstTime) tellWaiting();
      const own = new AbortController();
      newest = own;
      running.add(own);
      timer = setTimeout(startNext, nextIsNew() ? firstChunkMs : firstChunkMs * (++rounds + 1)); // 10 s, then 20, 30, 40…

      tryModel(model, signal ? AbortSignal.any([signal, own.signal]) : own.signal, firstTime).then(
        (result) => {
          if (over) return; // another model was first
          finish(own);
          // Going back to the preferred model is no fallback.
          resolve({ model, result, fellBackFrom: model === usual || model === models[0] ? undefined : usual });
        },
        (e) => {
          if (over) return; // cancelled by finish()
          running.delete(own);
          if (!refused) lastError = e;
          if (!isRetryable(e)) refused = true; // start no more, but a model that is already running may still answer
          if (isDailyLimit(e)) queue = queue.filter((m) => m !== model);
          if (!mayAskMore()) {
            clearTimeout(timer);
            timer = undefined;
          } else if (own === newest && nextIsNew()) return startNext(); // don't wait for the timer
          else if (running.size === 0) tellWaiting(); // all busy: the next request comes when the timer ends
          failIfNothingLeft();
        },
      );
    }

    /** Nothing is running and nothing will start: the caller tells the user to try again. */
    function failIfNothingLeft() {
      if (running.size > 0 || timer) return;
      finish();
      reject(lastError);
    }

    if (signal?.aborted) return onStop();
    signal?.addEventListener("abort", onStop);
    startNext();
  });
}

const defaultPause = (ms: number, signal?: AbortSignal) => sleep(ms, undefined, { signal });
