import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { McpSession } from "./client";
import { findTarget, lookupFor, toTarget } from "./target";

const lost = (item: "event" | "task") => ({ kind: "target", item, title: null });

describe("lookupFor", () => {
  it("asks for the same event as the call, on Google's calendar server", () => {
    expect(lookupFor("event", { eventId: "e1", summary: "New" })).toEqual({ server: "calendar", tool: "get_event", args: { eventId: "e1" } });
    expect(lookupFor("event", { eventId: "e1", calendarId: "team@example.com" })?.args).toEqual({ eventId: "e1", calendarId: "team@example.com" });
  });

  it("asks our own server for a task", () => {
    expect(lookupFor("task", { taskId: "t1", title: "New" })).toEqual({ server: "productivity", tool: "tasks_get", args: { taskId: "t1" } });
  });

  it("gives up without a usable id", () => {
    for (const id of [undefined, null, "", 42, { a: 1 }]) {
      expect(lookupFor("event", { eventId: id })).toBeNull();
      expect(lookupFor("task", { taskId: id })).toBeNull();
    }
  });
});

describe("toTarget", () => {
  it("reads an event with a time, an all-day one, and a whole series", () => {
    const event = { id: "e1", summary: "Test S3", start: { dateTime: "2026-12-29T14:00:00+08:00" } };
    expect(toTarget("event", event)).toEqual({ kind: "target", item: "event", title: "Test S3", when: "2026-12-29T14:00:00+08:00" });
    expect(toTarget("event", { ...event, start: { date: "2026-12-29" } })).toMatchObject({ when: "2026-12-29" });
    expect(toTarget("event", { ...event, recurrence: ["RRULE:FREQ=WEEKLY"] })).toMatchObject({ series: true });
    expect(toTarget("event", { ...event, recurrence: [] })).not.toHaveProperty("series", true);
  });

  it("reads a task", () => {
    const task = { id: "t1", title: "Test S3", due: "2026-12-30", status: "needsAction" };
    expect(toTarget("task", { task })).toEqual({ kind: "target", item: "task", title: "Test S3", when: "2026-12-30" });
    expect(toTarget("task", { task: { id: "t1", title: "No date" } }).when).toBeUndefined();
  });

  it("cleans titles, and names a blank one", () => {
    expect(toTarget("event", { id: "e1", summary: "Pay\u202E  me\nnow" }).title).toBe("Pay me now");
    expect(toTarget("event", { id: "e1", summary: "x".repeat(500) }).title).toHaveLength(100);
    expect(toTarget("event", { id: "e1", summary: "\u200B" }).title).toBe("(no title)");
    expect(toTarget("event", { id: "e1" }).title).toBe("(no title)");
    expect(toTarget("task", { task: { id: "t1", title: " " } }).title).toBe("(untitled)");
  });

  it("counts a cancelled event, or an answer without an id, as not found", () => {
    expect(toTarget("event", { id: "e1", summary: "Gone", status: "cancelled" })).toEqual(lost("event"));
    for (const output of [null, undefined, "text", 42, [], {}, { text: "Not JSON" }, { id: 5 }, { task: null }]) {
      expect(toTarget("event", output)).toEqual(lost("event"));
      expect(toTarget("task", output)).toEqual(lost("task"));
    }
  });

  it("survives fields of the wrong type", () => {
    const event = { id: "e1", summary: 42, start: { dateTime: {} }, recurrence: "weekly" };
    expect(toTarget("event", event)).toEqual({ kind: "target", item: "event", title: "(no title)" });
    expect(toTarget("event", { id: "e1", summary: "A", start: null })).toEqual({ kind: "target", item: "event", title: "A" });
  });
});

describe("findTarget", () => {
  const session = (callTool: unknown) => ({ callTool }) as McpSession;
  const answers = (result: unknown) => vi.fn().mockResolvedValue(result);
  const never = () => new Promise<never>(() => {});
  const open = () => new AbortController().signal;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    expect(vi.getTimerCount()).toBe(0); // no lookup leaves its timer behind
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("looks up nothing for a tool that changes no existing item", async () => {
    const callTool = vi.fn();
    expect(await findTarget(session(callTool), "tasks_create", { title: "A" }, open())).toBeNull();
    expect(await findTarget(session(callTool), "discord_post", {}, open())).toBeNull();
    expect(callTool).not.toHaveBeenCalled();
  });

  it.each(["update_event", "delete_event", "respond_to_event"])("looks up the event for %s", async (tool) => {
    const callTool = answers({ content: [], structuredContent: { id: "e1", summary: "Test S3" } });
    expect(await findTarget(session(callTool), tool, { eventId: "e1" }, open())).toMatchObject({ item: "event", title: "Test S3" });
    expect(callTool).toHaveBeenCalledExactlyOnceWith("calendar", "get_event", { eventId: "e1" }, expect.any(AbortSignal));
  });

  it.each(["tasks_update", "tasks_delete", "tasks_complete"])("looks up the task for %s, also from JSON text", async (tool) => {
    const callTool = answers({ content: [{ type: "text", text: '{"task":{"id":"t1","title":"Test S3"}}' }] });
    expect(await findTarget(session(callTool), tool, { taskId: "t1" }, open())).toMatchObject({ item: "task", title: "Test S3" });
    expect(callTool).toHaveBeenCalledExactlyOnceWith("productivity", "tasks_get", { taskId: "t1" }, expect.any(AbortSignal));
  });

  it("gives title null when the lookup fails in any way", async () => {
    const failures = [
      answers({ isError: true, content: [{ type: "text", text: "No task with that id." }] }),
      answers({ content: [{ type: "text", text: "Not JSON" }] }),
      answers({}), // not even content
      vi.fn().mockRejectedValue(new Error("network")),
      vi.fn(() => {
        throw new Error("at once");
      }),
    ];
    for (const callTool of failures) {
      expect(await findTarget(session(callTool), "tasks_delete", { taskId: "t1" }, open())).toEqual(lost("task"));
    }
    expect(await findTarget(null, "tasks_delete", { taskId: "t1" }, open())).toEqual(lost("task")); // Google not connected
  });

  it("doesn't call anything without an id", async () => {
    const callTool = vi.fn();
    expect(await findTarget(session(callTool), "delete_event", { eventId: 42 }, open())).toEqual(lost("event"));
    expect(callTool).not.toHaveBeenCalled();
  });

  it("stops waiting after 5 s, even when the call never ends, and cancels it", async () => {
    const callTool = vi.fn<(...args: unknown[]) => Promise<never>>(never); // like a connection that hangs: it ignores the signal
    const done = vi.fn();
    const lookup = findTarget(session(callTool), "tasks_delete", { taskId: "t1" }, open()).then(done);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await lookup;
    expect(done).toHaveBeenCalledWith(lost("task"));
    expect((callTool.mock.calls[0][3] as AbortSignal).aborted).toBe(true);
  });

  it("ignores a call that fails after the limit", async () => {
    // Vitest fails the run on an unhandled rejection, so reaching the end is the check.
    const late = () => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("late")), 15_000));
    const lookup = findTarget(session(late), "tasks_delete", { taskId: "t1" }, open());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await lookup).toEqual(lost("task"));
    await vi.advanceTimersByTimeAsync(10_000);
  });

  it("returns at once on Stop", async () => {
    const stop = new AbortController();
    const lookup = findTarget(session(never), "tasks_delete", { taskId: "t1" }, stop.signal);
    stop.abort();
    expect(await lookup).toEqual(lost("task")); // no timer was advanced
    expect(console.error).not.toHaveBeenCalled(); // the user's choice, not an error
  });
});
