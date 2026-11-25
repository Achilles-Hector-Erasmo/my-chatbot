import "server-only";
import type { StreamEvent } from "./types";

// Server side: StreamEvent → one JSON line each, as a ReadableStream for the Response body. Phase 2.
export type Send = (event: StreamEvent) => void;

export const NDJSON_HEADERS = {
    "content-type": "application/x-ndjson; charset=utf-8",
    "cache-control": "no-store",
};

export function ndjsonStream(producer: (send: Send) => Promise<void>): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder();
    let open = true;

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
