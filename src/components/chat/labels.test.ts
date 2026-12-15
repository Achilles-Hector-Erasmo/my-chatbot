import { describe, expect, it } from "vitest";
import { toolLabel, toolLine, whoIsAffected } from "./labels";

describe("toolLabel", () => {
  it("uses the friendly name, or the raw one for unknown tools", () => {
    expect(toolLabel("tasks_list")).toBe("Tasks");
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
    expect(whoIsAffected("tasks_create", "low")).toBe("Only your Google Tasks.");
    expect(whoIsAffected("other_tool", "high")).toBe("This may affect other people.");
  });
});