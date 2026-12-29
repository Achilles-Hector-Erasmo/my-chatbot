import { describe, expect, it } from "vitest";
import { compareTasks, savedAgo, savedNote, whyNoList } from "./sync";

const essay = { id: "t1", title: "Essay", due: "2026-12-30" };
const milk = { id: "t2", title: "Buy milk" };

describe("compareTasks", () => {
  it("nothing saved yet → everything is saved", () => {
    expect(compareTasks([], [essay, milk])).toEqual({ save: [essay, { ...milk, due: undefined }], remove: [] });
  });

  it("the same list, in another order → nothing to do", () => {
    expect(compareTasks([essay, milk], [milk, essay])).toEqual({ save: [], remove: [] });
  });

  it.each([
    ["a new title", { ...essay, title: "Essay, final" }],
    ["a new due date", { ...essay, due: "2026-12-31" }],
    ["a removed due date", { ...essay, due: undefined }],
  ])("%s → only that task is saved", (_, changed) => {
    expect(compareTasks([essay, milk], [changed, milk])).toEqual({ save: [changed], remove: [] });
  });

  it("a completed or deleted task is missing from Google's list → it is removed", () => {
    expect(compareTasks([essay, milk], [milk])).toEqual({ save: [], remove: ["t1"] });
  });

  it("no open tasks left → the copy is emptied", () => {
    expect(compareTasks([essay, milk], [])).toEqual({ save: [], remove: ["t1", "t2"] });
  });

  it("never passes on the notes", () => {
    const fromGoogle = { ...essay, notes: "private", status: "needsAction" };
    expect(compareTasks([], [fromGoogle]).save).toEqual([essay]);
  });

  it("more than 100 tasks: one added, one changed, one removed", () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ id: `n${i}`, title: `Task ${i}`, due: "2026-12-30" }));
    const fresh = [...many.slice(1, 249), { ...many[249], title: "Changed" }, essay];
    expect(compareTasks(many, fresh)).toEqual({ save: [{ ...many[249], title: "Changed" }, essay], remove: ["n0"] });
  });
});

describe("savedAgo", () => {
  const now = new Date("2026-12-29T12:00:00Z");
  it.each([
    ["2026-12-29T12:00:05Z", "just now"], // a sync that finished after this page began
    ["2026-12-29T11:59:01Z", "just now"],
    ["2026-12-29T11:59:00Z", "1 minute ago"],
    ["2026-12-29T11:00:01Z", "59 minutes ago"],
    ["2026-12-29T11:00:00Z", "1 hour ago"],
    ["2026-12-28T12:00:01Z", "23 hours ago"],
    ["2026-12-28T12:00:00Z", "1 day ago"],
    ["2026-12-20T12:00:00Z", "9 days ago"],
  ])("%s → %s", (syncedAt, text) => {
    expect(savedAgo(new Date(syncedAt), now)).toBe(text);
  });
});

describe("tasks that couldn't be updated", () => {
  const now = new Date("2026-12-29T12:00:00Z");

  it("only a 401 means that access has expired", () => {
    expect(whyNoList(new Error("Google Tasks returned HTTP 401."))).toBe("expired");
    expect(whyNoList(new Error("Google Tasks returned HTTP 500."))).toBe("failed");
    expect(whyNoList(new TypeError("fetch failed"))).toBe("failed");
  });

  it("the note says how old they are, and what to do", () => {
    expect(savedNote("expired", new Date("2026-12-26T12:00:00Z"), now)).toBe("Saved 3 days ago. Sign in again to update.");
    expect(savedNote("failed", new Date("2026-12-29T10:00:00Z"), now)).toBe("Couldn't reach Google. Saved 2 hours ago.");
  });
});
