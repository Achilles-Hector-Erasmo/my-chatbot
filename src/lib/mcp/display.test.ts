import { describe, expect, it } from "vitest";
import { summarizeCall, toDisplay } from "./display";

// Tool output comes from outside (Google preview APIs, and emails anyone can send), so treat it as untrusted.
describe("toDisplay", () => {
  it("keeps https links and drops anything else", () => {
    const display = toDisplay("list_events", {
      events: [
        { summary: "Safe", htmlLink: "https://calendar.google.com/event?eid=1" },
        { summary: "Evil", htmlLink: "javascript:alert(1)" },
      ],
    });
    expect(display).toMatchObject({
      kind: "events",
      items: [{ link: "https://calendar.google.com/event?eid=1" }, { link: undefined }],
    });
  });

  it("does not crash on missing or empty output", () => {
    expect(toDisplay("list_events", null)).toEqual({ kind: "events", items: [] });
    expect(toDisplay("search_threads", {})).toEqual({ kind: "emails", items: [] });
    expect(toDisplay("tasks_list", undefined)).toEqual({ kind: "tasks", items: [] });
  });

  it("fills in missing titles and subjects", () => {
    expect(toDisplay("list_events", { events: [{}] })).toMatchObject({ items: [{ title: "(no title)", start: "" }] });
    expect(toDisplay("get_message", { sender: "a@example.com" })).toMatchObject({ subject: "(no subject)", body: "" });
  });

  it("shows the newest message of each email thread", () => {
    const display = toDisplay("search_threads", {
      threads: [{ messages: [{ subject: "Old" }, { subject: "New", sender: "ann@example.com" }] }],
    });
    expect(display).toMatchObject({ kind: "emails", items: [{ subject: "New", from: "ann@example.com" }] });
  });

  it("cuts very long email bodies", () => {
    const display = toDisplay("get_message", { plaintextBody: "x".repeat(5000) });
    expect(display?.kind === "email" && display.body.length).toBe(2000);
  });

  it("shows a created or completed task with the tasks card", () => {
    const task = { id: "t1", title: "Finish README", due: "2026-11-27", status: "needsAction" };
    expect(toDisplay("tasks_create", { task })).toEqual({ kind: "tasks", items: [task] });
    expect(toDisplay("tasks_complete", {})).toBeNull(); // no task in the output: status line only
  });

  it("returns no card for tools without one", () => {
    expect(toDisplay("list_calendars", { calendars: [] })).toBeNull();
    expect(toDisplay("delete_event", {})).toBeNull();
  });
});

// The text on an approval card. Gemini wrote the input, so expect anything.
describe("summarizeCall", () => {
  it.each([
    ["tasks_create", { title: "Finish README", due: "2026-11-27" }, 'Create the task "Finish README", due 2026-11-27'],
    ["tasks_create", { title: "Call mom" }, 'Create the task "Call mom"'],
    ["tasks_create", { title: 42 }, 'Create the task ""'], // wrong type: shown empty, not crashed
    ["tasks_complete", { taskId: "abc" }, "Mark a task as completed"],
    ["some_new_tool", {}, "Run some_new_tool"],
  ])("%s %j → %s", (tool, input, expected) => {
    expect(summarizeCall(tool, input)).toBe(expected);
  });

  it("cuts very long titles", () => {
    expect(summarizeCall("tasks_create", { title: "x".repeat(500) }).length).toBeLessThan(230);
  });
});