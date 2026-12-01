import { describe, expect, it } from "vitest";
import type { Part } from "@google/genai";
import { hasPending, pendingResponse, resolvePending } from "./pending";

// A turn where Gemini asked for two tools at once: a read (already ran) and a write (waiting for approval).
const turn: Part[] = [
    { functionCall: { id: "c1", name: "tasks_list", args: {} } },
    { functionCall: { id: "c2", name: "tasks_create", args: {title: "Finish README" } } },
    { functionResponse: { id: "c1", name: "tasks_list", response: { output: { tasks: [] } } } },
    { functionResponse: { id: "c2", name: "tasks_create", response: pendingResponse("row-2") } },
];

describe("pending tool calls", () => {
    it("a turn with a placeholder is pending", () => {
        expect(hasPending(turn)).toBe(true);
    });

    it("resolvePending swaps only that call's placeholder, in the same position", () => {
        const done = resolvePending(turn, "row-2", { output: { task: { id: "t9" } } });

        expect(done[3]).toEqual({ functionResponse: { id: "c2", name: "tasks_create", response: { output: { task: { id: "t9" } } } }});
        expect(done.slice(0, 3)).toEqual(turn.slice(0, 3)); // the calls and the other result are untouched
        expect(hasPending(done)).toBe(false);
    });

    it("an unknown id changes nothing", () => {
        expect(resolvePending(turn, "someone-else", { output: {} })).toEqual(turn);
    });

    it("does not change the original array (the caller may still need it)", () => {
        resolvePending(turn, "row-2", { output: {} });
        expect(hasPending(turn)).toBe(true);
    });
});