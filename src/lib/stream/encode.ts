import "server-only";
import { after } from "next/server";
import type { StreamEvent } from "./types";

// Server side: StreamEvent → one JSON line each, as a ReadableStream for the Response body. Phase 2.
export type Send = (event: StreamEvent) => void;

export const NDJSON_HEADERS = {
    "content-type": "application/x-ndjson; charset=utf-8",
    "cache-control": "no-store",
};

/** Passes events on and remembers the reply's text, for the heartbeat to save. text: what a paused reply already said. */
export function collectText(write: Send, text = "") {
    const send: Send = (event) => {
        if (event.type === "text-delta") text += event.delta;
        write(event);
    };
    return { send, soFar: () => text };
}

/** The producer runs to its end even if the browser leaves: after() keeps the function alive for it, up to maxDuration (M1). */
export function ndjsonStream(producer: (send: Send) => Promise<void>): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder();
    let open = true;
    let finish!: () => void;
    after(new Promise<void>((resolve) => { finish = resolve; }));

    return new ReadableStream({
        async start(controller) {
            const send: Send = (event) => {
                if (!open) return; // client went away: keep running (to save), just stop writing
                try {
                    controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
                } catch {
                    open = false;
                }
            };
            try {
                await producer(send);
            }   catch (e) {
                console.error("[chat stream]", e);
                send({ type: "error", message: "Something went wrong on the server.", retryable: true });
            }
            finish();
            if (open) {
                open = false;
                controller.close();
            }
        },
        cancel() {
            open = false;
        },
    });
}
