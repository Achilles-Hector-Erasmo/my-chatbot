import { describe, expect, it } from "vitest";
import { isEmptyReply, isRepeatOf } from "./retry";

describe("isRepeatOf", () => {
  it("is a repeat when the last message is the same user text (the failed reply saved nothing)", () => {
    expect(isRepeatOf({ role: "user", content: "List my tasks" }, "List my tasks")).toBe(true);
  });

  it("is not a repeat when a reply was saved after it", () => {
    expect(isRepeatOf({ role: "assistant", content: "List my tasks" }, "List my tasks")).toBe(false);
  });

  it("is not a repeat for different text or an empty chat", () => {
    expect(isRepeatOf({ role: "user", content: "List my tasks" }, "List my events")).toBe(false);
    expect(isRepeatOf(undefined, "List my tasks")).toBe(false);
  });
});

describe("isEmptyReply", () => {
  const reply = { role: "assistant", content: "", parts: null, status: "interrupted" };

  it("is empty when it ended, or was cut off, before producing anything", () => {
    expect(isEmptyReply(reply)).toBe(true);
    expect(isEmptyReply({ ...reply, parts: [], status: "streaming" })).toBe(true);
  });

  it("is not empty with text or parts, and never a question or a finished reply", () => {
    expect(isEmptyReply({ ...reply, content: "Photosynthesis is" })).toBe(false);
    expect(isEmptyReply({ ...reply, parts: [{ text: "" }] })).toBe(false);
    expect(isEmptyReply({ ...reply, role: "user" })).toBe(false);
    expect(isEmptyReply({ ...reply, status: "complete" })).toBe(false);
  });
});
