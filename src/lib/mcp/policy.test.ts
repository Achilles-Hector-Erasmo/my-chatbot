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
    ["create_draft", { to: ["hervey@example.com"], subject: "Hi" }, "low"],
    ["create_event", { summary: "Focus time", startTime: "2026-11-27T14:00:00" }, "low"],
    ["create_event", { summary: "Focus time", attendees: [] }, "low"],
    ["create_event", { summary: "Meeting", attendees: [{ email: "hervey@example.com" }] }, "high"],
    ["create_event", { summary: "Meeting", attendeeEmails: ["hervey@example.com"] }, "high"],
    ["discord_post", { channel: "team-updates", text: "Hello" }, "high"],
    ["delete_event", { eventId: "abc" }, "high"],
    ["some_new_tool", {}, "high"],
  ] as const)("%s %j → %s", (tool, args, risk) => {
    expect(classifyRisk(tool, args)).toBe(risk);
  });
});

describe("needsApproval", () => {
  it.each([
    // [mode, risk, needs approval?]
    ["ask", "read_only", false],
    ["ask", "low", true],
    ["ask", "high", true],
    ["smart", "read_only", false],
    ["smart", "low", false],
    ["smart", "high", true],
    ["allow_all", "read_only", false],
    ["allow_all", "low", false],
    ["allow_all", "high", false],
  ] as [ApprovalMode, ToolRisk, boolean][])("%s + %s → %s", (mode, risk, expected) => {
    expect(needsApproval(mode, risk)).toBe(expected);
  });
});