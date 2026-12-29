import { describe, expect, it } from "vitest";
import { draftId, lastSavedId } from "./draft";

describe("lastSavedId", () => {
  it("is the last message with a real id", () => {
    expect(lastSavedId([{ id: "q1" }, { id: "a1" }])).toBe("a1");
    expect(lastSavedId([{ id: draftId() }, { id: "a1" }])).toBe("a1"); // asked and answered on this page
  });

  it("skips a question that was never saved", () => {
    expect(lastSavedId([{ id: "q1" }, { id: "a1" }, { id: draftId() }])).toBe("a1");
  });

  it("is null when nothing comes before: a new first message", () => {
    expect(lastSavedId([])).toBeNull();
    expect(lastSavedId([{ id: draftId() }])).toBeNull();
  });
});
