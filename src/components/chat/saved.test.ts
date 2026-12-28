import { describe, expect, it } from "vitest";
import { INTERRUPTED } from "./labels";
import { savedStatus, toChatMessage, type MessageRow, type ToolCallRow } from "./saved";

const reply: MessageRow = {
  id: "m1", role: "assistant", content: "Hel", parts: null, status: "streaming", heartbeatAt: new Date(), alive: true, stopRequested: false,
};

describe("savedStatus", () => {
  it.each([
    ["a running reply", {}, "streaming"],
    ["a reply whose server died", { alive: false }, "cut_off"],
    ["a reply the user stopped", { status: "interrupted", stopRequested: true }, "interrupted"],
    ["a reply that failed or hit the time limit", { status: "interrupted" }, "cut_off"],
    ["an early end saved before M1", { status: "interrupted", heartbeatAt: null }, "interrupted"],
    ["a finished reply", { status: "complete", alive: false }, "complete"],
    ["a paused reply", { status: "awaiting_approval", alive: false }, "awaiting_approval"],
  ] as [string, Partial<MessageRow>, string][])("%s", (_name, change, expected) => {
    expect(savedStatus({ ...reply, ...change })).toBe(expected);
  });
});

describe("toChatMessage", () => {
  const call: ToolCallRow = {
    id: "c1", messageId: "m1", tool: "tasks_create", input: { title: "Buy milk" }, risk: "low", status: "pending_approval", display: null, error: null,
  };

  it("keeps only the message's own tool calls, and gives a waiting one its card back", () => {
    const { tools } = toChatMessage(reply, [call, { ...call, id: "c2", messageId: "other" }]);
    expect(tools).toMatchObject([{ id: "c1", status: "pending_approval", approval: { risk: "low", input: { title: "Buy milk" } } }]);
  });

  it("shows an approved call as running only while its reply is", () => {
    const running = { ...call, status: "running" as const };
    expect(toChatMessage(reply, [running]).tools).toMatchObject([{ status: "running" }]);
    expect(toChatMessage({ ...reply, alive: false }, [running]).tools).toMatchObject([{ status: "failed", error: INTERRUPTED }]);
  });

  it("sends nothing the browser doesn't need", () => {
    expect(Object.keys(toChatMessage(reply, [])).sort()).toEqual(["content", "id", "role", "status", "tools"]);
  });
});
