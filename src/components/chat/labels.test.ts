import { describe, expect, it } from "vitest";
import { INTERRUPTED, savedToolState, toolLabel, toolLine, whoIsAffected } from "./labels";

describe("savedToolState", () => {
  it("shows a call still running in the database as cut off, never as plain failed", () => {
    expect(savedToolState("running", null)).toEqual({ status: "failed", error: INTERRUPTED });
    expect(savedToolState("approved", null)).toEqual({ status: "failed", error: INTERRUPTED });
  });

  it("keeps finished calls and their saved error", () => {
    expect(savedToolState("succeeded", null)).toEqual({ status: "succeeded", error: null });
    expect(savedToolState("failed", "HTTP 500")).toEqual({ status: "failed", error: "HTTP 500" });
    expect(savedToolState("rejected", "Rejected.")).toEqual({ status: "failed", error: "Rejected." });
  });
});

describe("toolLabel", () => {
  it("uses the friendly name, or the raw one for unknown tools", () => {
    expect(toolLabel("tasks_list")).toBe("Tasks");
    expect(["update_event", "delete_event", "respond_to_event", "tasks_update", "tasks_delete"].map(toolLabel)).toEqual([
      "Update event",
      "Delete event",
      "Reply to invitation",
      "Update task",
      "Delete task",
    ]);
    expect(toolLabel("new_tool")).toBe("new_tool");
  });
});

describe("toolLine", () => {
  it("shows running and done calls quietly", () => {
    expect(toolLine("running", "Tasks")).toEqual({ icon: "⏳", text: "Tasks…", tone: "muted" });
    expect(toolLine("succeeded", "Tasks")).toEqual({ icon: "✓", text: "Tasks", tone: "muted" });
  });

  it("shows the user's own choices as neutral, not as errors", () => {
    expect(toolLine("failed", "Create task", "Rejected.")).toEqual({ icon: "–", text: "Create task: cancelled", tone: "muted" });
    expect(toolLine("failed", "Create task", "Stopped.").tone).toBe("muted");
    expect(toolLine("failed", "Create task", "Skipped: a new message was sent.").tone).toBe("muted");
  });

  it("shows a cut-off call as a warning, without claiming it failed", () => {
    expect(toolLine("failed", "Create task", INTERRUPTED)).toEqual({
      icon: "⚠",
      text: "Create task: cut off before it finished. Check whether it ran.",
      tone: "error",
    });
  });

  it("shows real failures as errors", () => {
    expect(toolLine("failed", "Tasks", "HTTP 500")).toEqual({ icon: "✗", text: "Tasks: HTTP 500", tone: "error" });
    expect(toolLine("failed", "Tasks", null).text).toBe("Tasks: failed");
  });
});

describe("whoIsAffected", () => {
  it("names who an approval affects", () => {
    expect(whoIsAffected("create_event", "high")).toBe("Your guests get an email invitation.");
    expect(whoIsAffected("create_event", "low")).toBe("Only your calendar.");
    expect(whoIsAffected("discord_post", "high")).toBe("Everyone in the Discord channel will see it.");
    for (const tool of ["tasks_create", "tasks_update", "tasks_delete"]) expect(whoIsAffected(tool, "low")).toBe("Only your Google Tasks.");
    for (const tool of ["update_event", "delete_event"]) expect(whoIsAffected(tool, "high")).toBe("Any guests may get an email.");
    expect(whoIsAffected("respond_to_event", "high")).toBe("The organizer sees your reply and may get an email.");
    expect(whoIsAffected("other_tool", "high")).toBe("This may affect other people.");
  });
});