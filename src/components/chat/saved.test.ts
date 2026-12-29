import { describe, expect, it } from "vitest";
import { INTERRUPTED } from "./labels";
import { savedStatus, toChatMessage, toChatMessages, type MessageRow, type ToolCallRow } from "./saved";
import { CUT_OFF, CUT_OFF_ACTED, NO_ANSWER } from "./status";

const reply: MessageRow = {
  id: "m1", parentId: "q1", role: "assistant", content: "Hel", parts: null, status: "streaming", model: "fake", heartbeatAt: new Date(), alive: true, stopRequested: false,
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

  it("keeps the duplicate warning of a waiting call", () => {
    const display = { kind: "duplicate", count: 1, due: "2026-12-30" } as const;
    expect(toChatMessage(reply, [{ ...call, display }]).tools).toMatchObject([{ status: "pending_approval", display }]);
  });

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

describe("why a saved reply was cut off", () => {
  const cut: MessageRow = { ...reply, status: "interrupted", alive: false };
  const call = (tool: string, status: ToolCallRow["status"]): ToolCallRow => ({
    id: "c1", messageId: "m1", tool, input: {}, risk: "low", status, display: null, error: null,
  });
  const why = (row: Partial<MessageRow>, ...calls: ToolCallRow[]) => toChatMessage({ ...cut, ...row }, calls).cutOff;

  it("no model ever answered", () => {
    expect(why({ model: null, content: "" })).toBe(NO_ANSWER);
  });

  it("it had begun, and nothing was changed", () => {
    expect(why({})).toBe(CUT_OFF);
    expect(why({ content: "" }, call("tasks_list", "succeeded"))).toBe(CUT_OFF); // only read something
    expect(why({}, call("tasks_create", "rejected"))).toBe(CUT_OFF); // never ran
  });

  it("an action may have run: says to check first", () => {
    expect(why({}, call("tasks_create", "succeeded"))).toBe(CUT_OFF_ACTED);
    expect(why({}, call("tasks_create", "failed"))).toBe(CUT_OFF_ACTED); // Google may still have done it
    expect(why({ content: "" }, call("tasks_create", "running"))).toBe(CUT_OFF_ACTED);
  });

  it("the server died: which tools ran is unknown, so says to check first", () => {
    expect(why({ status: "streaming", model: null, content: "" })).toBe(CUT_OFF_ACTED);
  });

  it("another message's tool call doesn't count", () => {
    expect(why({}, { ...call("tasks_create", "succeeded"), messageId: "other" })).toBe(CUT_OFF);
  });

  it("no reason for a reply that is running, finished, or was stopped by the user", () => {
    for (const row of [{ status: "streaming", alive: true }, { status: "complete" }, { stopRequested: true }] as Partial<MessageRow>[])
      expect(why(row)).toBeUndefined();
  });
});

describe("toChatMessages", () => {
  const row = (id: string, parentId: string | null): MessageRow => ({
    ...reply, id, parentId, content: id, status: "complete", role: id.startsWith("q") ? "user" : "assistant",
  });
  const show = (rows: MessageRow[], leaf: string | null) => toChatMessages(rows, [], leaf).map((m) => [m.id, m.versions]);

  it("shows one version, and gives only the edited question its versions", () => {
    const rows = [row("q1", null), row("a1", "q1"), row("q2", "a1"), row("a2", "q2"), row("q2b", "a1"), row("a2b", "q2b")];
    const versions = ["q2", "q2b"];
    expect(show(rows, "a2b")).toEqual([["q1", undefined], ["a1", undefined], ["q2b", versions], ["a2b", undefined]]);
    expect(show(rows, "a2")).toEqual([["q1", undefined], ["a1", undefined], ["q2", versions], ["a2", undefined]]);
  });

  it("shows a chat from before M2 whole: its questions aren't versions of each other", () => {
    const rows = [row("q1", null), row("a1", null), row("q2", null), row("a2", null)];
    expect(show(rows, null)).toEqual([["q1", undefined], ["a1", undefined], ["q2", undefined], ["a2", undefined]]);
  });
});
