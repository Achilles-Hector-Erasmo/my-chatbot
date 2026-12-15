import { describe, expect, it } from "vitest";
import { isRepeatOf } from "./retry";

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