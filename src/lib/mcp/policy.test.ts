import { describe, expect, it } from "vitest";
import { classifyRisk, needsApproval, type ApprovalMode, type ToolRisk } from "./policy";

// The rules from plan §5.4, written as tables: one row = one case.
describe("classifyRisk", () => {
  it.each([
    // [tool, arguments, expected risk]
    ["list_events", {}, "read_only"],
    ["search_threads", { query: "invoice" }, "read_only"],
    ["tasks_list", {}, "read_only"],
    ["tasks_create", { title: "Finish README" }, "low"],
    ["tasks_complete", { taskId: "abc" }, "low"],
    ["tasks_update", { taskId: "abc", title: "Finish README" }, "low"],
    ["tasks_delete", { taskId: "abc" }, "low"],
    ["create_draft", { to: ["hervey@example.com"], subject: "Hi" }, "low"],
    ["create_event", { summary: "Focus time", startTime: "2026-11-27T14:00:00" }, "low"],
    ["create_event", { summary: "Focus time", attendees: [] }, "low"],
    ["create_event", { summary: "Meeting", attendees: [{ email: "hervey@example.com" }] }, "high"],
    ["create_event", { summary: "Meeting", attendeeEmails: ["hervey@example.com"] }, "high"],
    ["discord_post", { channel: "team-updates", text: "Hello" }, "high"],
    ["update_event", { eventId: "abc", startTime: "2026-11-27T15:00:00" }, "high"],
    ["update_event", { eventId: "abc", addedAttendees: [{ email: "hervey@example.com" }] }, "high"],
    ["respond_to_event", { eventId: "abc", responseStatus: "accepted" }, "high"],
    ["delete_event", { eventId: "abc" }, "high"],
    ["some_new_tool", {}, "high"],
  ] as const)("%s %j → %s", (tool, args, risk) => {
    expect(classifyRisk(tool, args)).toBe(risk);
  });
});

describe("needsApproval", () => {
  it.each([
    // [mode, risk, tool, needs approval?]
    ["ask", "read_only", "tasks_list", false],
    ["ask", "low", "tasks_create", true],
    ["ask", "high", "discord_post", true],
    ["smart", "read_only", "tasks_list", false],
    ["smart", "low", "tasks_create", false],
    ["smart", "high", "discord_post", true],
    ["allow_all", "read_only", "tasks_list", false],
    ["allow_all", "low", "tasks_create", false],
    ["allow_all", "high", "discord_post", false],
    ["ask", "low", "tasks_update", true],
    ["smart", "low", "tasks_update", false],
    ["allow_all", "low", "tasks_update", false],
    // Deletes: Smart asks even when the risk is low.
    ["ask", "low", "tasks_delete", true],
    ["smart", "low", "tasks_delete", true],
    ["allow_all", "low", "tasks_delete", false],
    ["ask", "high", "update_event", true],
    ["smart", "high", "update_event", true],
    ["allow_all", "high", "update_event", false],
    ["ask", "high", "respond_to_event", true],
    ["smart", "high", "respond_to_event", true],
    ["allow_all", "high", "respond_to_event", false],
    ["ask", "high", "delete_event", true],
    ["smart", "high", "delete_event", true],
    ["allow_all", "high", "delete_event", false],
  ] as [ApprovalMode, ToolRisk, string, boolean][])("%s + %s + %s → %s", (mode, risk, tool, expected) => {
    expect(needsApproval(mode, risk, tool)).toBe(expected);
  });
});