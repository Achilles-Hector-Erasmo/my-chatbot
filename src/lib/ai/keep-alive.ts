// Keeps a turn going on the server without the browser (M1). Every second it runs one small write (beat), which saves
// the text so far, shows the turn is still alive, and tells whether to stop. No SDK and no database here, so it can be tested.
export type Beat = "ok" | "stop" | "gone"; // stop: the user pressed Stop. gone: the chat was deleted

const EVERY_MS = 1_000; // so Stop takes about a second
const LIMIT_MS = 285_000; // Vercel ends the function at 300 s (maxDuration); the rest is for saving the turn

type Args = { beat: () => Promise<Beat>; startedAt: number }; // startedAt: when the request came in (Date.now())

/** signal: aborts the turn on Stop, on a deleted chat and at the time limit. end: call it when the turn is over. */
export function keepAlive({ beat, startedAt }: Args) {
  const controller = new AbortController();
  let busy = false; // a slow write: wait for it instead of sending more

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      if ((await beat()) !== "ok") controller.abort();
    } catch (e) {
      console.error("[heartbeat]", e instanceof Error ? e.message : e); // one missed beat is fine: the next comes in a second
    } finally {
      busy = false;
    }
  }

  const timer = setInterval(tick, EVERY_MS);
  const limit = setTimeout(
    () => controller.abort(new DOMException("The reply reached its time limit.", "TimeoutError")),
    Math.max(0, startedAt + LIMIT_MS - Date.now()),
  );
  return {
    signal: controller.signal,
    end() {
      clearInterval(timer);
      clearTimeout(limit);
    },
  };
}

/** The turn was ended by its time limit, not by the user. */
export const hitTimeLimit = (signal: AbortSignal) => signal.aborted && signal.reason?.name === "TimeoutError";

/** What the browser is told: a turn that ended early, but not by Stop (time limit, error, empty answer), was cut off. */
export function shownStatus<S extends string>(status: S, signal: AbortSignal) {
  const stopped = signal.aborted && !hitTimeLimit(signal);
  return status === "interrupted" && !stopped ? ("cut_off" as const) : status;
}
